// Roadmap fase 2: `npx tsc -p tsconfig.json` revisa cada módulo, pero los
// imports con `?v=` (cache-busting) quedan como `any` porque tsc no quita el
// sufijo. Este test arma el mismo programa con la API de TypeScript y resuelve
// los imports SIN el `?v=`, así también se revisan las llamadas ENTRE módulos
// (argumentos, propiedades y retornos). Solo informa errores de los módulos
// listados en tsconfig.json; los demás archivos que se cargan por import no se
// exigen todavía.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let ts = null;
try { ts = require('typescript'); } catch { /* sin devDependencies instaladas */ }

test('tipos entre módulos: sin errores en los módulos de tsconfig.json', { skip: ts ? false : 'falta typescript (npm ci)' }, () => {
  const cfgPath = path.join(raiz, 'tsconfig.json');
  const cfg = ts.getParsedCommandLineOfConfigFile(cfgPath, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(String(d.messageText)); } });
  const host = ts.createCompilerHost(cfg.options);
  host.resolveModuleNameLiterals = (lits, containing, _redir, options) =>
    lits.map((l) => ts.resolveModuleName(l.text.replace(/\?v=[^?#]*$/, ''), containing, options, host));
  const programa = ts.createProgram({ rootNames: cfg.fileNames, options: cfg.options, host });
  const objetivo = new Set(cfg.fileNames.map((f) => path.resolve(f)));
  const errores = ts.getPreEmitDiagnostics(programa)
    .filter((d) => d.file && objetivo.has(path.resolve(d.file.fileName)))
    .map((d) => {
      const { line, character } = d.file.getLineAndCharacterOfPosition(d.start);
      return `${path.relative(raiz, d.file.fileName)}(${line + 1},${character + 1}): TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
    });
  assert.deepEqual(errores, [], errores.join('\n'));
});
