// ============================================================================
// tests/tema-contraste.test.mjs — Etapa 4: Contraste WCAG 2.2 AA (6 fases × 4 modos)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { esPaginaTremor, marcadoPagina } from './marcado-paginas.mjs';
import {
  FASES_DIA,
  MODOS_TEMA,
  VALLENAR_LAT,
  VALLENAR_LON,
  calcularSol,
  calcularFaseDia,
  resolverEstadoTema
} from '../js/tema-dia.js';

function hexToRgb(hex) {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function parseColor(str) {
  const s = String(str || '').trim();
  if (s.startsWith('#')) return [...hexToRgb(s), 1];
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) throw new Error(`Color no reconocido: ${s}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
}

function blend(fg, bg) {
  const a = fg[3];
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
    1
  ];
}

function luminance(rgb) {
  const ch = rgb.slice(0, 3).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrastRatio(c1, c2) {
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function extractVars(css, selectorRegex) {
  const match = css.match(selectorRegex);
  if (!match) return {};
  const body = match[1];
  const out = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

const css = fs.readFileSync('css/tema-dia.css', 'utf8');

test('Etapa 4: css/tema-dia.css define @property, blur(16px), prefers-reduced-motion y zona neutra', () => {
  assert.ok(css.includes('@property --dia-bg-top'), 'Falta @property --dia-bg-top');
  assert.ok(css.includes('@property --dia-bg-mid'), 'Falta @property --dia-bg-mid');
  assert.ok(css.includes('@property --dia-bg-bot'), 'Falta @property --dia-bg-bot');
  assert.ok(css.includes('16px') && css.includes('backdrop-filter'), 'Falta backdrop-filter blur(16px)');
  assert.ok(css.includes('prefers-reduced-motion'), 'Falta soporte prefers-reduced-motion');
  assert.ok(css.includes('[data-zona-datos="neutra"]'), 'Falta selector neutro para vistas densas');
});

test('Etapa 4: colores ISA-18.2 son fijos y cumplen >= 4.5:1 con texto blanco', () => {
  const rootVars = extractVars(css, /:root\s*\{([^}]+)\}/);
  const white = [255, 255, 255, 1];
  for (const token of ['--isa-crit', '--isa-warn', '--isa-ok', '--isa-info']) {
    assert.ok(rootVars[token], `Falta token ${token}`);
    const ratio = contrastRatio(white, parseColor(rootVars[token]));
    assert.ok(ratio >= 4.5, `${token} (${rootVars[token]}) tiene contraste ${ratio.toFixed(2)} < 4.5`);
  }
  // Verificar que ninguna fase sobreescriba los colores de alarma
  const isaOverrides = css.match(/:root\[data-fase-dia="[^"]+"\][^{]*\{[^}]*--isa-/);
  assert.equal(isaOverrides, null, 'Las fases del día no deben sobreescribir colores ISA-18.2');
});

test('Etapa 4: contraste WCAG 2.2 AA en las 6 fases y los 4 modos', () => {
  const modeBlocks = {
    claro: extractVars(css, /:root\[data-modo-tema="claro"\]\s*\{([^}]+)\}/),
    oscuro: extractVars(css, /:root\[data-modo-tema="oscuro"\]\s*\{([^}]+)\}/),
    'turno-noche': extractVars(css, /:root\[data-modo-tema="turno-noche"\]\[data-turno-noche-activo="true"\]\s*\{([^}]+)\}/)
  };

  for (const fase of FASES_DIA) {
    const faseVars = extractVars(css, new RegExp(`:root\\[data-fase-dia="${fase}"\\][^{]*\\{([^}]+)\\}`));
    for (const modo of MODOS_TEMA) {
      const eff = modo === 'auto'
        ? faseVars
        : (modo === 'turno-noche' ? modeBlocks['turno-noche']
          : modo === 'terreno' ? (['madrugada', 'noche'].includes(fase) ? modeBlocks.oscuro : modeBlocks.claro)
          : modeBlocks[modo]);

      const bgMid = parseColor(eff['--dia-bg-mid']);
      const cardBg = blend(parseColor(eff['--dia-glass-bg']), bgMid);
      const text = parseColor(eff['--dia-text']);
      const muted = parseColor(eff['--dia-text-muted']);
      const border = parseColor(eff['--dia-border-strong']);

      const rText = contrastRatio(text, cardBg);
      const rMuted = contrastRatio(muted, cardBg);
      const rBorder = contrastRatio(border, cardBg);

      assert.ok(rText >= 4.5, `[${fase}/${modo}] texto principal contraste ${rText.toFixed(2)} < 4.5`);
      assert.ok(rMuted >= 4.5, `[${fase}/${modo}] texto secundario contraste ${rMuted.toFixed(2)} < 4.5`);
      assert.ok(rBorder >= 3.0, `[${fase}/${modo}] borde/ícono contraste ${rBorder.toFixed(2)} < 3.0`);
    }
  }
});

test('Etapa 4: js/tema-dia.js calcula sol real de Vallenar y 6 fases válidas', () => {
  const sol = calcularSol(new Date('2026-12-18T15:00:00Z'), VALLENAR_LAT, VALLENAR_LON);
  assert.ok(sol.salida instanceof Date && !Number.isNaN(sol.salida.getTime()));
  assert.ok(sol.puesta.getTime() > sol.salida.getTime());

  const fManana = calcularFaseDia(new Date('2026-12-18T13:30:00Z')); // 10:30 Chile
  const fTarde = calcularFaseDia(new Date('2026-12-18T19:00:00Z'));  // 16:00 Chile
  const fNoche = calcularFaseDia(new Date('2026-12-19T02:00:00Z'));  // 23:00 Chile
  assert.equal(fManana, 'manana');
  assert.equal(fTarde, 'tarde');
  assert.equal(fNoche, 'noche');

  const turnoActivo = resolverEstadoTema('turno-noche', new Date('2026-12-19T02:00:00Z'));
  assert.equal(turnoActivo.turnoNocheActivo, true);
  assert.equal(turnoActivo.temaEfectivo, 'dark');

  const turnoInactivo = resolverEstadoTema('turno-noche', new Date('2026-12-18T15:00:00Z'));
  assert.equal(turnoInactivo.turnoNocheActivo, false);
  assert.equal(turnoInactivo.temaEfectivo, 'light');


  const terrenoDia = resolverEstadoTema('terreno', new Date(Date.UTC(2026, 11, 18, 15, 0))); // 12:00 Chile
  assert.equal(terrenoDia.temaEfectivo, 'light');
  const terrenoNoche = resolverEstadoTema('terreno', new Date(Date.UTC(2026, 11, 19, 4, 0))); // 01:00 Chile
  assert.equal(terrenoNoche.temaEfectivo, 'dark');
});

test('Etapa 4: todas las páginas HTML enlazan tema-dia y tarjetas; vistas densas usan zona neutra', () => {
  const paginas = [
    'index.html',
    'ciclos.html',
    'hallazgos.html',
    'control-sap.html',
    'sensores-dynamox.html',
    'centro-operaciones.html',
    'mapa-planta.html',
    'analisis-aceite.html',
    'biblioteca.html',
    'espectros-ia.html',
    'informes-om.html',
    'mediciones-tag.html',
    'terreno.html',
    'usuarios.html'
  ];
  for (const pag of paginas) {
    const html = fs.readFileSync(pag, 'utf8');
    if (esPaginaTremor(pag)) {
      assert.ok(!html.includes('tema-dia') && !html.includes('./js/tarjetas.js'), `${pag} (Tremor) no debe cargar el tema del día ni las tarjetas Hark`);
      continue;
    }
    assert.ok(html.includes('./css/tema-dia.css'), `${pag} debe enlazar ./css/tema-dia.css`);
    assert.ok(html.includes('./js/tema-dia.js'), `${pag} debe enlazar ./js/tema-dia.js`);
    assert.ok(html.includes('./js/tarjetas.js'), `${pag} debe enlazar ./js/tarjetas.js`);
  }

  const vistasDensas = [
    'ciclos.html',
    'control-sap.html',
    'sensores-dynamox.html',
    'centro-operaciones.html',
    'mapa-planta.html'
  ];
  for (const pag of vistasDensas) {
    const html = marcadoPagina(pag);
    assert.ok(
      /<main[^>]*data-zona-datos="neutra"/.test(html),
      `${pag} debe marcar <main data-zona-datos="neutra"> según punto 48`
    );
  }
});
