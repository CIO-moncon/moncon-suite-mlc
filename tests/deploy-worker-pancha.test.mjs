// El workflow que publica worker-pancha no pide secretos en el código: sin
// CLOUDFLARE_API_TOKEN termina con aviso; con él prueba y luego despliega.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('deploy-worker-pancha: se salta sin secreto, prueba antes de desplegar y no toca las claves de los modelos', () => {
  const y = fs.readFileSync('.github/workflows/deploy-worker-pancha.yml', 'utf8');
  assert.match(y, /paths:[\s\S]*'worker-pancha\/\*\*'/);
  assert.match(y, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(y, /if \[ -z "\$CLOUDFLARE_API_TOKEN" \]/);
  assert.ok(y.indexOf('npm test') > 0 && y.indexOf('npm test') < y.lastIndexOf('run: npx wrangler deploy'));
  const sinComentarios = y.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
  assert.doesNotMatch(sinComentarios, /GROQ_API_KEY|OPENROUTER_API_KEY|wrangler secret put/);
});

test('deploy-worker-pancha: se dispara con cada módulo de js/ que el Worker empaqueta', () => {
  const y = fs.readFileSync('.github/workflows/deploy-worker-pancha.yml', 'utf8');
  const rutas = [...y.matchAll(/^\s*- '([^']+)'$/gm)].map((m) => m[1]);
  const cubre = (f) => rutas.some((r) => (r.endsWith('/**') ? f.startsWith(r.slice(0, -2)) : r === f));
  const vistos = new Set();
  const pila = [];
  for (const m of fs.readFileSync('worker-pancha/src/agentes/kpis-compartidos.ts', 'utf8').matchAll(/from '\.\.\/\.\.\/\.\.\/(js\/[^']+)'/g)) pila.push(m[1]);
  while (pila.length) {
    const f = pila.pop();
    if (vistos.has(f)) continue;
    vistos.add(f);
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"](\.[^'"?]+)/g)) {
      pila.push(new URL(m[1], `file:///${f}`).pathname.slice(1));
    }
  }
  assert.ok(vistos.has('js/equipos-maestro.js') && vistos.has('js/kpis-compartidos-core.js'));
  for (const f of vistos) assert.ok(cubre(f), `${f} debe estar en on.push.paths`);
});
