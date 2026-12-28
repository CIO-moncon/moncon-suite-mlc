// armar-tremor-css.mjs — css/tremor.css = tremor-base.css + tremor-adaptadores.css + tremor-paginas.css
// Uso: npm run build:tremor-css  (tests/tremor-css.test.mjs exige que el archivo comiteado coincida)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PARTES = ['css/tremor-base.css', 'css/tremor-adaptadores.css', 'css/tremor-paginas.css'];

export function armarTremorCss() {
  return PARTES.map((p) => fs.readFileSync(path.join(RAIZ, p), 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(path.join(RAIZ, 'css/tremor.css'), armarTremorCss());
  console.log(`[css] css/tremor.css (${fs.statSync(path.join(RAIZ, 'css/tremor.css')).size} B)`);
}
