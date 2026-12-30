// Velocidad 2 — regla "archivo cambiado ⇒ ?v= cambiado" (scripts/version-cambia.mjs).
// El SW sirve caché primero las URLs con ?v=: un módulo que cambia con la misma ?v= no llega
// a los equipos instalados hasta la siguiente CACHE_VERSION.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { referencias, sinSubirVersion, revisar } from '../scripts/version-cambia.mjs';

test('detecta un módulo cambiado que se sigue pidiendo con la misma ?v=', () => {
  const antes = referencias([
    "import { a } from './utils.js?v=2026-12-22f';",
    '<script type="module" src="./js/hallazgos.js?v=2026-12-30v4"></script>',
  ]);
  const despues = referencias([
    "import { a } from './utils.js?v=2026-12-22f';",
    '<script type="module" src="./js/hallazgos.js?v=2026-12-30v5"></script>',
  ]);
  assert.deepEqual(sinSubirVersion(['js/utils.js', 'js/hallazgos.js'], antes, despues),
    [{ archivo: 'js/utils.js', version: '2026-12-22f' }]);
});

test('ignora trozos con hash (sin ?v=), archivos nuevos y archivos que no son JS/CSS', () => {
  const antes = referencias(["import './viejo.js?v=1';"]);
  const despues = referencias(["import './viejo.js?v=1';", "import './nuevo.js?v=1';", "import './tremor/react-AbC.js';"]);
  assert.deepEqual(sinSubirVersion(['js/nuevo.js', 'js/tremor/react-AbC.js', 'index.html', 'docs/x.md'], antes, despues), []);
});

test('una ?v= mezclada (vieja en algún importador) también cuenta como no subida', () => {
  const antes = referencias(["import './x.js?v=a';"]);
  const despues = referencias(["import './x.js?v=a';", "import './x.js?v=b';"]);
  assert.equal(sinSubirVersion(['js/x.js'], antes, despues).length, 1);
});

test('el árbol de trabajo cumple la regla frente a la base disponible', () => {
  // origin/main si existe (local y en PR); si no (checkout superficial), el último commit.
  let base = process.env.VCHECK_BASE || 'origin/main';
  try { execFileSync('git', ['rev-parse', '--verify', '--quiet', `${base}^{commit}`], { stdio: 'ignore' }); } catch { base = 'HEAD'; }
  const malos = revisar(base);
  assert.deepEqual(malos, [], `Cambiaron sin subir su ?v= (frente a ${base}): ${malos.map((m) => m.archivo).join(', ')}`);
});
