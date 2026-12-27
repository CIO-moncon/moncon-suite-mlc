// Forma de onda (roadmap fase 4): lectores UFF 58/58b, CSV y WAV escritos desde
// cero, métricas, espectro, envolvente, kurtograma, STFT, engranes y el
// generador sintético, todo probado con señales de frecuencia conocida.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  fft, metricasSenal, espectroAmplitud, espectroEnvolvente, kurtogramaRapido, espectrograma,
  generarSenalSintetica, analizarFormaOnda, picosPrincipales, reducirMinMax, TIPOS_SINTETICOS, KURTOSIS_IMPULSIVA
} from '../js/workers/forma-onda-core.js';
import { leerUff, leerCsvFormaOnda, leerWav, leerArchivoFormaOnda, escribirUff58Ascii, escribirWav16, registro6 } from '../js/forma-onda-lectores.js';
import { evaluarRodamiento, patronesEje, analizarEngrane } from '../js/diagnostico-espectral.js';

const FS = 25600;
const RPM = 1480;
const EJE = RPM / 60;
const cerca = (a, b, tol) => Math.abs(a - b) <= tol;
const seno = (n, fs, f, a = 1) => Float64Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / fs));

test('FFT radix-2 coincide con la DFT directa', () => {
  const n = 16;
  const x = Array.from({ length: n }, (_, i) => Math.sin(i) + 0.3 * Math.cos(3 * i));
  const re = Float64Array.from(x);
  const im = new Float64Array(n);
  fft(re, im);
  for (let k = 0; k < n; k++) {
    let r = 0; let s = 0;
    for (let t = 0; t < n; t++) { r += x[t] * Math.cos((2 * Math.PI * k * t) / n); s -= x[t] * Math.sin((2 * Math.PI * k * t) / n); }
    assert.ok(cerca(re[k], r, 1e-9) && cerca(im[k], s, 1e-9), `bin ${k}`);
  }
  // Inversa (sin escalar) devuelve N·x
  fft(re, im, true);
  x.forEach((v, i) => assert.ok(cerca(re[i] / n, v, 1e-9)));
  assert.throws(() => fft(new Float64Array(12), new Float64Array(12)), /potencia de 2/);
});

test('métricas de un seno: RMS = A/√2, pico A, p-p 2A, cresta √2, curtosis 1,5', () => {
  const m = metricasSenal(seno(FS, FS, 50, 2));
  assert.ok(cerca(m.rms, 2 / Math.SQRT2, 1e-3));
  assert.ok(cerca(m.pico, 2, 1e-3));
  assert.ok(cerca(m.picoPico, 4, 2e-3));
  assert.ok(cerca(m.factorCresta, Math.SQRT2, 1e-3));
  assert.ok(cerca(m.curtosis, 1.5, 1e-3));
  // Ruido gaussiano: curtosis ≈ 3
  const r = generarSenalSintetica({ tipo: 'desbalance', ruido: 1, duracion: 4, rpm: 60 });
  const soloRuido = Float64Array.from(r.datos, (v, i) => v - Math.sin((2 * Math.PI * 1 * i) / FS) - 0.08 * Math.sin((2 * Math.PI * 2 * i) / FS + 0.4));
  assert.ok(cerca(metricasSenal(soloRuido).curtosis, 3, 0.15));
});

test('espectro de amplitud: pico en la frecuencia y amplitud del seno (Hann, Welch)', () => {
  const esp = espectroAmplitud(seno(FS * 2, FS, 125, 0.7), FS, { nfft: 8192 });
  const k = esp.mags.indexOf(Math.max(...esp.mags));
  assert.ok(cerca(esp.freqs[k], 125, esp.df));
  assert.ok(cerca(esp.mags[k], 0.7, 0.03), `amplitud ${esp.mags[k]}`);
  assert.ok(esp.promedios > 1);
  assert.ok(Array.isArray(esp.freqs) && Array.isArray(esp.mags), 'arreglos comunes para el OS-CFAR');
});

test('generador sintético: cada tipo existe y la verdad trae sus frecuencias', () => {
  for (const tipo of Object.keys(TIPOS_SINTETICOS)) {
    const s = generarSenalSintetica({ tipo, duracion: 0.5 });
    assert.equal(s.datos.length, FS / 2);
    assert.equal(s.fs, FS);
  }
  assert.throws(() => generarSenalSintetica({ tipo: 'otra' }), /desconocido/);
  const a = generarSenalSintetica({ tipo: 'engrane', semilla: 3, duracion: 0.1 });
  const b = generarSenalSintetica({ tipo: 'engrane', semilla: 3, duracion: 0.1 });
  assert.deepEqual(Array.from(a.datos.slice(0, 50)), Array.from(b.datos.slice(0, 50)), 'reproducible con la misma semilla');
});

test('desbalance: 1X domina el espectro y el diagnóstico de eje lo reconoce', () => {
  const s = generarSenalSintetica({ tipo: 'desbalance', duracion: 4, rpm: RPM });
  const r = analizarFormaOnda(s.datos, FS, { stft: false });
  const [p] = picosPrincipales(r.espectro, { ejeHz: EJE });
  assert.ok(cerca(p.hz, EJE, r.espectro.df));
  assert.ok(patronesEje(r.espectro, EJE).some((x) => x.patron === 'Desbalance'));
});

test('desalineamiento: 2X sobre 1X y el diagnóstico de eje marca desalineación', () => {
  const s = generarSenalSintetica({ tipo: 'desalineamiento', duracion: 4, rpm: RPM });
  const r = analizarFormaOnda(s.datos, FS, { stft: false });
  const [p] = picosPrincipales(r.espectro, { ejeHz: EJE });
  assert.ok(cerca(p.orden, 2, 0.05));
  assert.ok(patronesEje(r.espectro, EJE).some((x) => x.patron === 'Desalineación'));
});

test('falla de pista externa: el kurtograma halla banda impulsiva y la envolvente respalda BPFO', () => {
  const bpfo = 3.57 * EJE;
  const s = generarSenalSintetica({ tipo: 'pista_externa', duracion: 4, rpm: RPM, frecuencias: { bpfo } });
  assert.ok(metricasSenal(s.datos).curtosis > 4, 'impactos: curtosis alta');
  const r = analizarFormaOnda(s.datos, FS, { stft: false });
  assert.equal(r.envolvente.origenBanda, 'kurtograma');
  assert.ok(r.kurtograma.mejor.kurtosis >= KURTOSIS_IMPULSIVA);
  const [p] = picosPrincipales(r.envolvente, { ejeHz: EJE, fMin: 5 });
  assert.ok(cerca(p.hz, bpfo, 2 * r.envolvente.df), `pico ${p.hz} vs BPFO ${bpfo}`);
  const ev = evaluarRodamiento(r.envolvente, { bpfo, bpfi: 5.43 * EJE, bsf: 2.32 * EJE, ftf: 0.397 * EJE }, { ejeHz: EJE, bandaEnvolventeHz: r.envolvente.banda.ancho });
  assert.equal(ev.resultado, 'indicada');
  assert.equal(ev.candidatos[0].clave, 'bpfo');
});

test('falla de pista interna: BPFI con bandas laterales a ±1X en la envolvente', () => {
  const bpfi = 5.43 * EJE;
  const s = generarSenalSintetica({ tipo: 'pista_interna', duracion: 4, rpm: RPM, frecuencias: { bpfi } });
  const r = analizarFormaOnda(s.datos, FS, { stft: false });
  const ev = evaluarRodamiento(r.envolvente, { bpfo: 3.57 * EJE, bpfi, bsf: 2.32 * EJE, ftf: 0.397 * EJE }, { ejeHz: EJE, bandaEnvolventeHz: r.envolvente.banda.ancho });
  assert.equal(ev.candidatos[0]?.clave, 'bpfi');
  const c = ev.chequeos.find((x) => x.clave === 'bpfi');
  assert.ok(c.corroboracion.some((x) => x.clase === 'banda lateral' && x.cuenta), 'banda lateral ±1X cuenta');
});

test('envolvente con banda manual: respeta f1/f2 y limita el rango al ancho', () => {
  const s = generarSenalSintetica({ tipo: 'pista_externa', duracion: 2, rpm: RPM });
  const e = espectroEnvolvente(s.datos, FS, { f1: 2400, f2: 4000 });
  assert.ok(cerca(e.banda.f1, 2400, 1) && cerca(e.banda.f2, 4000, 1));
  assert.ok(e.freqs[e.freqs.length - 1] <= e.banda.ancho + e.df);
  assert.throws(() => espectroEnvolvente(s.datos, FS, { f1: 3000, f2: 2000 }), /f2 > f1/);
});

test('kurtograma: el ruido gaussiano no es impulsivo y la señal sin impactos usa la banda por defecto', () => {
  const s = generarSenalSintetica({ tipo: 'desbalance', duracion: 2, rpm: RPM, ruido: 0.3 });
  const k = kurtogramaRapido(s.datos, FS);
  assert.ok(k.mejor.kurtosis < KURTOSIS_IMPULSIVA, `kurtosis ${k.mejor.kurtosis}`);
  assert.ok(k.niveles.some((n) => !Number.isInteger(n.nivel)), 'incluye niveles de 1/3');
  assert.ok(k.niveles.find((n) => n.nivel === 3).bandas.length === 8);
  const r = analizarFormaOnda(s.datos, FS, { stft: false });
  assert.equal(r.envolvente.origenBanda, 'defecto');
});

test('espectrograma (STFT): sigue un cambio de frecuencia en el tiempo', () => {
  const n = FS * 2;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * (i < n / 2 ? 500 : 2000) * i) / FS);
  const st = espectrograma(x, FS, { nfft: 1024, maxCuadros: 60, maxFrecs: 512 });
  assert.ok(st.cuadros <= 60 && st.filas <= 513);
  const pico = (c) => { let mf = 0; for (let f = 1; f < st.filas; f++) if (st.db[c * st.filas + f] > st.db[c * st.filas + mf]) mf = f; return st.frecs[mf]; };
  assert.ok(cerca(pico(2), 500, 2 * st.df));
  assert.ok(cerca(pico(st.cuadros - 3), 2000, 2 * st.df));
  assert.ok(st.maxDb > st.minDb);
});

test('engrane: GMF = dientes × 1X con bandas laterales ±1X (modulado); sin dientes, sin datos', () => {
  const s = generarSenalSintetica({ tipo: 'engrane', duracion: 4, rpm: RPM, dientes: 23 });
  const esp = espectroAmplitud(s.datos, FS, { nfft: 16384 });
  const g = analizarEngrane(esp, { ejeHz: EJE, dientes: 23 });
  assert.ok(cerca(g.gmfHz, 23 * EJE, 0.01));
  assert.equal(g.estado, 'modulado');
  assert.ok(g.bandasLaterales >= 2 && g.ser > 0.3);
  assert.equal(analizarEngrane(esp, { ejeHz: EJE }).estado, 'sin_datos');
  // Un seno puro en el GMF: engrane sin modulación
  const puro = espectroAmplitud(Float64Array.from(seno(FS * 4, FS, 23 * EJE, 0.5), (v, i) => v + 0.01 * Math.sin(i * 1.7) * Math.cos(i * 0.31)), FS, { nfft: 16384 });
  assert.notEqual(analizarEngrane(puro, { ejeHz: EJE, dientes: 23 }).estado, 'modulado');
  // GMF sobre el rango del espectro
  assert.equal(analizarEngrane({ ...esp, freqs: esp.freqs.slice(0, 200), mags: esp.mags.slice(0, 200) }, { ejeHz: EJE, dientes: 23 }).estado, 'fuera_rango');
});

test('reducirMinMax conserva el pico de la señal al dibujarla', () => {
  const x = new Float64Array(100000);
  x[54321] = 9;
  const r = reducirMinMax(x, 500);
  assert.equal(Math.max(...r.max), 9);
  assert.ok(r.max.length <= 500);
});

// ---------------------------------------------------------------- lectores
test('UFF 58 ASCII: ida y vuelta conserva fs y datos; varios datasets y uno que no es 58', () => {
  const s = generarSenalSintetica({ tipo: 'desbalance', duracion: 0.05, fs: 10240 });
  const uno = escribirUff58Ascii({ datos: s.datos, fs: 10240, nombre: 'MH2709 LOA', unidad: 'g', nodo: 7, direccion: 3 });
  const otro = '    -1\n   151\nMODELO\n    -1\n';
  const r = leerUff(otro + uno + escribirUff58Ascii({ datos: seno(512, 5120, 100), fs: 5120, nombre: 'Segundo' }));
  assert.equal(r.canales.length, 2);
  assert.equal(r.omitidos[0].dataset, '151');
  const c = r.canales[0];
  assert.ok(cerca(c.fs, 10240, 0.01));
  assert.equal(c.datos.length, s.datos.length);
  assert.equal(c.unidad, 'g');
  assert.equal(c.direccion, 'Z+');
  assert.equal(c.nodo, 7);
  assert.equal(c.magnitud, 'aceleración');
  assert.ok(c.nombre.startsWith('MH2709 LOA'));
  for (let i = 0; i < 50; i++) assert.ok(cerca(c.datos[i], s.datos[i], Math.abs(s.datos[i]) * 1e-5 + 1e-9));
  assert.ok(cerca(r.canales[1].fs, 5120, 0.01));
});

test('UFF 58 ASCII: números E13.5 pegados sin espacio y exponente con D', () => {
  const cab = [
    '    -1', '    58', 'Pegados', 'NONE', 'NONE', 'NONE', 'NONE',
    '    1         1    0    0 NONE          1    1 NONE          0    0',  // sin ancho fijo: por espacios
    '         2         6         1  0.00000E+00  1.00000D-03  0.00000E+00',
    '        17    0    0    0 Time                 s                   ',
    '        12    0    0    0 Accel                m/s2                ',
    '         0    0    0    0 NONE                 NONE                ',
    '         0    0    0    0 NONE                 NONE                ',
    '-1.00000E+00 2.50000E-01-3.00000E+00 4.00000E+00-5.00000E-01 6.00000E+00',
    '    -1', ''
  ].join('\r\n');
  const { canales } = leerUff(cab);
  assert.deepEqual(Array.from(canales[0].datos), [-1, 0.25, -3, 4, -0.5, 6]);
  assert.ok(cerca(canales[0].fs, 1000, 1e-6));
  assert.equal(canales[0].unidad, 'm/s2');
});

function uff58b({ datos, fs, littleEndian = true, doble = false }) {
  const tam = doble ? 8 : 4;
  const n = datos.length;
  const ascii = [
    'Binario', 'NONE', 'NONE', 'NONE', 'NONE',
    registro6({ nodo: 3, direccion: 2 }),
    `${String(doble ? 4 : 2).padStart(10)}${String(n).padStart(10)}         1  0.00000E+00${(1 / fs).toExponential(5).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2').padStart(13)}  0.00000E+00`,
    '        17    0    0    0 Time                 s                   ',
    '        12    0    0    0 Accel                g                   ',
    '         0    0    0    0 NONE                 NONE                ',
    '         0    0    0    0 NONE                 NONE                '
  ];
  const head = `    -1\n    58b${String(littleEndian ? 1 : 2).padStart(6)}${'2'.padStart(6)}${'11'.padStart(12)}${String(n * tam).padStart(12)}     0     0           0           0\n${ascii.join('\n')}\n`;
  const bin = new Uint8Array(n * tam);
  const v = new DataView(bin.buffer);
  datos.forEach((x, i) => (doble ? v.setFloat64(i * tam, x, littleEndian) : v.setFloat32(i * tam, x, littleEndian)));
  const pie = '\n    -1\n';
  const enc = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));
  const out = new Uint8Array(head.length + bin.length + pie.length);
  out.set(enc(head), 0); out.set(bin, head.length); out.set(enc(pie), head.length + bin.length);
  return out;
}

test('UFF 58b binario: simple little-endian y doble big-endian', () => {
  const datos = Array.from(seno(1000, 8192, 250, 1.5));
  const a = leerUff(uff58b({ datos, fs: 8192 })).canales[0];
  assert.equal(a.datos.length, 1000);
  assert.ok(cerca(a.fs, 8192, 0.1));
  assert.ok(cerca(a.datos[123], datos[123], 1e-6));
  assert.equal(a.direccion, 'Y+');
  const b = leerUff(uff58b({ datos, fs: 8192, littleEndian: false, doble: true })).canales[0];
  assert.equal(b.datos[321], datos[321]);
  // Un 58b seguido de un 58 ASCII en el mismo archivo
  const mixto = new Uint8Array([...uff58b({ datos, fs: 8192 }), ...Uint8Array.from(escribirUff58Ascii({ datos: seno(64, 1000, 10), fs: 1000 }), (ch) => ch.charCodeAt(0))]);
  assert.equal(leerUff(mixto).canales.length, 2);
});

test('UFF: sin dataset 58 o con un espectro complejo da un error claro', () => {
  assert.throws(() => leerUff('    -1\n   151\nX\n    -1\n'), /datasets 58/);
  const complejo = escribirUff58Ascii({ datos: [1, 2, 3, 4, 5, 6], fs: 100 }).replace(/^(\s+)2(\s+6\s+1)/m, '$15$2');
  assert.throws(() => leerUff(complejo), /complejo/);
});

test('CSV: tiempo,valor calcula fs; solo valores toma fs de la cabecera o del parámetro', () => {
  const filas = ['tiempo (s);aceleracion (g)'];
  for (let i = 0; i < 200; i++) filas.push(`${(i / 2000).toFixed(6).replace('.', ',')};${Math.sin(i / 3).toFixed(5).replace('.', ',')}`);
  const a = leerCsvFormaOnda(filas.join('\n'));
  assert.ok(cerca(a.canales[0].fs, 2000, 0.01));
  assert.equal(a.canales[0].datos.length, 200);
  assert.equal(a.canales[0].unidad, 'g');
  // Coma decimal en una sola columna (3+ decimales)
  const dec = leerCsvFormaOnda(Array.from({ length: 30 }, (_, i) => `-0,${String(100 + i).padStart(4, '0')}`).join('\n'), { fs: 500 });
  assert.equal(dec.canales.length, 1);
  assert.ok(cerca(dec.canales[0].datos[0], -0.01, 1e-9));
  const b = leerCsvFormaOnda(['# Sample rate: 25.6 kHz', ...Array.from({ length: 100 }, (_, i) => String(Math.cos(i)))].join('\n'));
  assert.equal(b.canales[0].fs, 25600);
  const c = leerCsvFormaOnda(Array.from({ length: 64 }, (_, i) => `${i % 5},${(i * 7) % 3}`).join('\n'), { fs: 1000 });
  assert.equal(c.canales.length, 2, 'dos columnas de valores (la primera no crece: no es tiempo)');
  assert.throws(() => leerCsvFormaOnda(Array.from({ length: 40 }, (_, i) => String(i % 7)).join('\n')), /frecuencia de muestreo/);
  const ms = leerCsvFormaOnda(['t (ms),x', ...Array.from({ length: 50 }, (_, i) => `${i * 0.5},${i % 4}`)].join('\n'));
  assert.ok(cerca(ms.canales[0].fs, 2000, 0.01), 'tiempo en milisegundos');
});

test('WAV: PCM 16 bits ida y vuelta, flotante estéreo y 24 bits', () => {
  const x = seno(4096, 8000, 440, 0.8);
  const w = leerWav(escribirWav16({ datos: x, fs: 8000 }));
  assert.equal(w.canales[0].fs, 8000);
  assert.equal(w.canales[0].datos.length, 4096);
  const esp = espectroAmplitud(w.canales[0].datos, 8000, { nfft: 4096 });
  assert.ok(cerca(esp.freqs[esp.mags.indexOf(Math.max(...esp.mags))], 440, esp.df));
  // Estéreo flotante 32 bits
  const n = 100;
  const buf = new ArrayBuffer(44 + n * 8);
  const v = new DataView(buf);
  const t = (p, s) => [...s].forEach((ch, i) => v.setUint8(p + i, ch.charCodeAt(0)));
  t(0, 'RIFF'); v.setUint32(4, 36 + n * 8, true); t(8, 'WAVE'); t(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 3, true); v.setUint16(22, 2, true); v.setUint32(24, 48000, true); v.setUint32(28, 48000 * 8, true); v.setUint16(32, 8, true); v.setUint16(34, 32, true);
  t(36, 'data'); v.setUint32(40, n * 8, true);
  for (let i = 0; i < n; i++) { v.setFloat32(44 + i * 8, 0.5, true); v.setFloat32(48 + i * 8, -0.25, true); }
  const st = leerWav(buf);
  assert.equal(st.canales.length, 2);
  assert.equal(st.canales[1].datos[10], -0.25);
  // 24 bits: -1 (0x800000) y +0.5
  const b24 = new ArrayBuffer(44 + 6);
  const v24 = new DataView(b24);
  const t24 = (p, s) => [...s].forEach((ch, i) => v24.setUint8(p + i, ch.charCodeAt(0)));
  t24(0, 'RIFF'); v24.setUint32(4, 42, true); t24(8, 'WAVE'); t24(12, 'fmt '); v24.setUint32(16, 16, true);
  v24.setUint16(20, 1, true); v24.setUint16(22, 1, true); v24.setUint32(24, 1000, true); v24.setUint32(28, 3000, true); v24.setUint16(32, 3, true); v24.setUint16(34, 24, true);
  t24(36, 'data'); v24.setUint32(40, 6, true);
  [0x00, 0x00, 0x80, 0x00, 0x00, 0x40].forEach((x2, i) => v24.setUint8(44 + i, x2));
  assert.deepEqual(Array.from(leerWav(b24).canales[0].datos), [-1, 0.5]);
  assert.throws(() => leerWav(new Uint8Array(20)), /WAV/);
});

test('leerArchivoFormaOnda elige el lector por extensión o contenido', () => {
  const wav = escribirWav16({ datos: seno(256, 1000, 50), fs: 1000 });
  assert.equal(leerArchivoFormaOnda('x.bin', wav).tipo, 'wav');
  const uff = Uint8Array.from(escribirUff58Ascii({ datos: seno(256, 1000, 50), fs: 1000 }), (c) => c.charCodeAt(0));
  assert.equal(leerArchivoFormaOnda('medicion.unv', uff).tipo, 'uff');
  assert.equal(leerArchivoFormaOnda('sin-extension', uff).tipo, 'uff');
  const csv = Uint8Array.from(Array.from({ length: 30 }, (_, i) => `${i / 100},${i % 3}`).join('\n'), (c) => c.charCodeAt(0));
  assert.equal(leerArchivoFormaOnda('a.csv', csv).tipo, 'csv');
});

test('rendimiento JS: 4 s a 25,6 kHz se analizan completos en menos de 2 s (sin WASM)', () => {
  const s = generarSenalSintetica({ tipo: 'pista_externa', duracion: 4 });
  const t0 = performance.now();
  const r = analizarFormaOnda(s.datos, FS);
  const ms = performance.now() - t0;
  assert.ok(ms < 2000, `tardó ${Math.round(ms)} ms`);
  assert.ok(r.espectrograma && r.kurtograma && r.envolvente);
});

test('las señales no van a la base: lectores, núcleo y Worker no importan Firebase', () => {
  for (const f of ['js/forma-onda-lectores.js', 'js/workers/forma-onda-core.js', 'js/workers/forma-onda.worker.js']) {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /firebase|\bref\(|storage/i, f);
  }
});
