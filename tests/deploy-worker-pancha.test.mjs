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
