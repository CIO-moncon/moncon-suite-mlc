// El Worker está en TypeScript estricto: wrangler compila src/index.ts, no
// quedan .js en src/ y el CI revisa los tipos antes de las pruebas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const listar = (dir) => fs.readdirSync(path.join(raiz, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? listar(path.join(dir, e.name)) : [path.join(dir, e.name)]));

test('wrangler compila src/index.ts y src/ no tiene .js', () => {
  assert.match(leer('wrangler.toml'), /^main = "src\/index\.ts"$/m);
  const archivos = listar('src');
  assert.deepEqual(archivos.filter((f) => f.endsWith('.js')), []);
  assert.ok(archivos.includes(path.join('src', 'tipos.ts')));
});

test('tsconfig estricto, solo sintaxis que se borra al compilar, sin emitir', () => {
  const { compilerOptions: c } = JSON.parse(leer('tsconfig.json'));
  assert.equal(c.strict, true);
  assert.equal(c.noEmit, true);
  assert.equal(c.erasableSyntaxOnly, true);
  assert.equal(c.verbatimModuleSyntax, true);
});

test('typecheck en package.json y en el CI y el deploy (con Node 22)', () => {
  const pkg = JSON.parse(leer('package.json'));
  assert.equal(pkg.scripts.typecheck, 'tsc -p tsconfig.json');
  assert.ok(pkg.devDependencies.typescript && pkg.devDependencies['@cloudflare/workers-types']);
  const ci = fs.readFileSync(path.join(raiz, '..', '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /npm --prefix worker-pancha run typecheck/);
  const deploy = fs.readFileSync(path.join(raiz, '..', '.github/workflows/deploy-worker-pancha.yml'), 'utf8');
  assert.match(deploy, /node-version: 22/);
  assert.ok(deploy.indexOf('npm run typecheck') > 0 && deploy.indexOf('npm run typecheck') < deploy.lastIndexOf('run: npx wrangler deploy'));
});
