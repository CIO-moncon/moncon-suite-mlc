import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluarVibracionIso,
  evaluarAceiteNorma,
  evaluarTermografiaNeta,
  normalizarSeveridadHallazgo,
  renderChipSemaforo
} from '../js/umbrales-norma.js';

import { agruparAlarmasPorEquipo } from '../js/alarmas-isa18.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function hexToRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hex1, hex2) {
  const l1 = relLuminance(hexToRgb(hex1));
  const l2 = relLuminance(hexToRgb(hex2));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

test('WCAG 2.2 AA: contraste >= 4.5:1 en textos y chips solidos (Sala y Terreno)', () => {
  // Modo Sala (oscuro)
  assert.ok(contrastRatio('#e5e7eb', '#111827') >= 4.5, 'Texto principal sobre fondo oscuro');
  assert.ok(contrastRatio('#e5e7eb', '#1b2433') >= 4.5, 'Texto principal sobre tarjeta oscura');
  assert.ok(contrastRatio('#9aa4b2', '#1b2433') >= 4.5, 'Texto secundario sobre tarjeta oscura');
  assert.ok(contrastRatio('#9cc3dc', '#1b2433') >= 4.5, 'Texto acento petroleo sobre tarjeta oscura');
  assert.ok(contrastRatio('#ffffff', '#3b6e8f') >= 4.5, 'Texto blanco sobre boton acento oscuro');
  assert.ok(contrastRatio('#422006', '#FDE047') >= 4.5, 'Chip precaucion oscuro');
  assert.ok(contrastRatio('#431407', '#FB923C') >= 4.5, 'Chip alerta oscuro');
  assert.ok(contrastRatio('#FFFFFF', '#DC2626') >= 4.5, 'Chip critico oscuro');

  // Modo Terreno (claro)
  assert.ok(contrastRatio('#0f172a', '#f1f5f9') >= 4.5, 'Texto principal sobre fondo claro');
  assert.ok(contrastRatio('#475569', '#ffffff') >= 4.5, 'Texto secundario sobre tarjeta clara');
  assert.ok(contrastRatio('#ffffff', '#4a4744') >= 4.5, 'Texto blanco sobre boton acento claro (neutro cálido)');
  assert.ok(contrastRatio('#4a4744', '#f1f5f9') >= 4.5, 'Acento claro como texto sobre fondo claro');
  assert.ok(contrastRatio('#422006', '#FACC15') >= 4.5, 'Chip precaucion claro');
  assert.ok(contrastRatio('#431407', '#F97316') >= 4.5, 'Chip alerta claro');
  assert.ok(contrastRatio('#FFFFFF', '#DC2626') >= 4.5, 'Chip critico claro');
});

test('CSS tremor.css: semáforo ISA-101 con tokens --status-*, acento separado de info y chips de todos los niveles', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'tremor.css'), 'utf8');
  const claro = css.slice(0, css.indexOf('html[data-ui="tremor"].dark {'));
  const oscuro = css.slice(css.indexOf('html[data-ui="tremor"].dark {'));
  for (const bloque of [claro, oscuro]) {
    for (const t of ['--status-info', '--status-ok', '--status-warn', '--status-crit', '--mp-accent']) assert.match(bloque, new RegExp(`${t}:\\s*#[0-9a-f]{6}`, 'i'), `Falta ${t}`);
  }
  assert.ok(css.includes('.mp-chip--crit'), 'Chip crítico');
  assert.ok(css.includes('.mp-chip--nodata'), 'Nivel Sin dato/Detenido con forma distinta');
});

test('umbrales-norma: ISO 20816-3/9, ISO 4406 + ASTM D7720 y NETA Delta T', () => {
  const g2Rig = evaluarVibracionIso(2.0, { tipo: 'Bomba centrífuga' });
  assert.equal(g2Rig.nivel, 'PRECAUCION');
  assert.match(g2Rig.norma, /ISO 20816-3/);

  const hpgr = evaluarVibracionIso(7.8, { descripcion: 'Reductor planetario HPGR' });
  assert.equal(hpgr.nivel, 'CRITICO');
  assert.match(hpgr.norma, /ISO 20816-9/);

  const oil = evaluarAceiteNorma({ codigoIso: '20/18/15', objetivoIso: '18/16/13', valorParametro: 120, historialValores: [20, 22, 19, 21, 20] });
  assert.equal(oil.nivel, 'CRITICO');
  assert.match(oil.norma, /ISO 4406/);

  const termo = evaluarTermografiaNeta(15);
  assert.equal(termo.nivel, 'PRECAUCION');
  assert.match(termo.norma, /NETA/);

  assert.equal(normalizarSeveridadHallazgo('MEDIA'), 'PRECAUCION');
  const chipUnack = renderChipSemaforo('CRITICO', { noReconocida: true });
  assert.ok(chipUnack.includes('mp-alarm--unack'));
  const chipAck = renderChipSemaforo('CRITICO', { noReconocida: false });
  assert.ok(!chipAck.includes('mp-alarm--unack'));
});

test('alarmas-isa18: agrupa por equipo (anti-avalancha), reconoce y suprime temporalmente', () => {
  const eventos = [
    { mh: 'MH2709', area: 'AREA 52', nivel: 'ALERTA', tecnica: 'VIBRACION', detalle: 'Punto 1H' },
    { mh: 'MH2709', area: 'AREA 52', nivel: 'CRITICO', tecnica: 'VIBRACION', detalle: 'Punto 2V' },
    { mh: 'MH2712', area: 'AREA 52', nivel: 'PRECAUCION', tecnica: 'ACEITE', detalle: 'ISO +1' }
  ];

  // Sin estados guardados: MH2709 agrupa 2 eventos en 1 alarma critica parpadeando
  const res1 = agruparAlarmasPorEquipo(eventos, {}, 1000);
  assert.equal(res1.activas.length, 2);
  assert.equal(res1.activas[0].mh, 'MH2709');
  assert.equal(res1.activas[0].puntosEnAlarma, 2);
  assert.equal(res1.activas[0].debeParpadear, true);
  assert.equal(res1.activas[1].debeParpadear, false);

  // Al reconocer MH2709, deja de parpadear; al suprimir MH2712, pasa a suprimidas
  const estados = {
    // Desde 2026-12-26 el reconocimiento lleva la prioridad en el id (ISA-18.2: re-anunciar al escalar).
    MH2709_CONSOLIDADA_P1: { reconocidaPor: 'Ana', reconocidaEn: 900 },
    MH2712_CONSOLIDADA: { suprimidaHasta: 5000, motivoSupresion: 'Mantencion programada' }
  };
  const res2 = agruparAlarmasPorEquipo(eventos, estados, 1000);
  assert.equal(res2.activas.length, 1);
  assert.equal(res2.activas[0].debeParpadear, false);
  assert.equal(res2.suprimidas.length, 1);
  assert.equal(res2.suprimidas[0].mh, 'MH2712');
});
