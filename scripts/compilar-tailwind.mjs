// ============================================================================
// compilar-tailwind.mjs — Compila css/tailwind-input.css → css/tailwind.min.css
// ----------------------------------------------------------------------------
// Uso: npm run build:css   (o: node scripts/compilar-tailwind.mjs [salida])
//
// Es el mismo proceso del CLI de Tailwind v4 (`tailwindcss -i … -o … --minify`:
// compilar con @tailwindcss/node y optimizar con Lightning CSS) más un paso en
// medio: los colores con opacidad (bg-white/10, text-sky-200/80, from-[#04101F]/97)
// salen como rgb con alfa, igual que en Tailwind 3, en vez de oklab().
//
// Por qué. Tailwind v4 escribe `color-mix(in oklab, #fff 10%, transparent)` y
// Lightning CSS lo resuelve a `oklab(100% 0 0/.1)`. Se ve casi igual, pero:
//   · getComputedStyle devuelve oklab(…) y la prueba de contraste (y cualquier
//     script que lea colores) espera rgb();
//   · el viaje sRGB → oklab → sRGB redondea ±1 en cada canal en miles de píxeles.
// Mezclar un color con `transparent` solo le pone alfa, así que el resultado
// exacto es el mismo hex con esa opacidad; eso es lo que se escribe aquí.
// tests/css-compilado.mjs usa esta misma función para validar el archivo comiteado.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(RAIZ, 'node_modules/@tailwindcss/cli/dist/index.mjs');
const ENTRADA = 'css/tailwind-input.css';

const hexARgb = (hex) => {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};

/** color-mix(in oklab, #hex N%, transparent) → rgb(r g b / N%) (solo hex de 3 o 6 dígitos). */
export function alfaEnRgb(css) {
  return css.replace(/color-mix\(in oklab, (#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}) ([\d.]+)%, transparent\)/g, (_, hex, pct) => {
    const [r, g, b] = hexARgb(hex);
    return `rgb(${r} ${g} ${b} / ${pct}%)`;
  });
}

/** Devuelve el CSS minificado tal como debe quedar en css/tailwind.min.css. */
export async function compilarTailwind() {
  if (!fs.existsSync(CLI)) throw new Error('Falta @tailwindcss/cli: corre `npm ci` en la raíz.');
  // 1) Tailwind sin optimizar (el CLI escribe a stdout con -o -).
  const crudo = execFileSync(process.execPath, [CLI, '-i', `./${ENTRADA}`, '-o', '-'], { cwd: RAIZ, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
  // 2) Opacidades en rgb y 3) la misma optimización que hace `--minify`.
  const { optimize } = await import(pathToFileURL(path.join(RAIZ, 'node_modules/@tailwindcss/node/dist/index.mjs')).href);
  return optimize(alfaEnRgb(crudo), { file: path.join(RAIZ, ENTRADA), minify: true }).code;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const salida = path.resolve(RAIZ, process.argv[2] || 'css/tailwind.min.css');
  const t0 = performance.now();
  fs.writeFileSync(salida, await compilarTailwind());
  console.log(`[css] ${path.relative(RAIZ, salida)} (${fs.statSync(salida).size} B) en ${Math.round(performance.now() - t0)} ms`);
}
