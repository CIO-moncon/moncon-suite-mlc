// ============================================================================
// version-cambia.mjs — regla "archivo cambiado ⇒ ?v= cambiado"
// ----------------------------------------------------------------------------
// El Service Worker sirve caché primero las URLs con ?v= (velocidad 2): con la
// misma ?v= el navegador sigue usando la copia guardada. Si un módulo cambia y
// nadie sube su ?v= (ni la de sus importadores), los equipos ya instalados no
// ven el cambio hasta la siguiente CACHE_VERSION. Este script compara el árbol
// de trabajo con una revisión base y lista los archivos JS/CSS que cambiaron
// pero se siguen pidiendo con una ?v= que ya existía en la base.
//   node scripts/version-cambia.mjs [base]   (base: origin/main por defecto)
// Sale con 1 si encuentra alguno. Sin dependencias.
// ============================================================================
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const REF = /([\w.-]+\.(?:js|css))\?v=([0-9A-Za-z-]+)/g;

/** Archivos que pueden pedir módulos con ?v= (los mismos que revisa version-unica-modulos). */
export function archivosConReferencias(raiz = '.') {
  const lista = (dir, filtro, rec) => {
    const abs = posix.join(raiz, dir);
    if (!existsSync(abs)) return [];
    return readdirSync(abs).flatMap((n) => {
      const rel = dir === '.' ? n : posix.join(dir, n);
      if (rec && statSync(posix.join(raiz, rel)).isDirectory()) return n === 'node_modules' || n.startsWith('.') ? [] : lista(rel, filtro, rec);
      return filtro(n) ? [rel] : [];
    });
  };
  return [
    ...lista('.', (n) => n.endsWith('.html'), false),
    ...lista('terreno', (n) => n.endsWith('.html'), false),
    ...lista('js', (n) => n.endsWith('.js'), true),
    ...lista('src', (n) => /\.tsx?$/.test(n), true),
    ...(existsSync(posix.join(raiz, 'sw.js')) ? ['sw.js'] : []),
  ];
}

/** Map nombre-de-archivo → Set de ?v= con que se pide, a partir de textos. */
export function referencias(textos) {
  const v = new Map();
  for (const t of textos) {
    for (const m of t.matchAll(REF)) {
      if (!v.has(m[1])) v.set(m[1], new Set());
      v.get(m[1]).add(m[2]);
    }
  }
  return v;
}

/**
 * Archivos cambiados que se siguen pidiendo con una ?v= que ya estaba en la base.
 * @param {string[]} cambiados rutas (js/x.js, css/y.css) cuyo contenido cambió
 * @param {Map<string, Set<string>>} antes referencias en la base
 * @param {Map<string, Set<string>>} despues referencias en el árbol actual
 */
export function sinSubirVersion(cambiados, antes, despues) {
  const malos = [];
  for (const f of cambiados) {
    if (!/\.(?:js|css)$/.test(f)) continue;
    const nombre = posix.basename(f);
    const ahora = despues.get(nombre);
    const base = antes.get(nombre);
    if (!ahora || !base) continue; // sin ?v= (trozos con hash) o archivo nuevo: la URL ya es otra
    const repetidas = [...ahora].filter((x) => base.has(x));
    if (repetidas.length) malos.push({ archivo: f, version: repetidas.join(', ') });
  }
  return malos;
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** Revisa el árbol de trabajo de `raiz` contra `base` (una revisión de git). */
export function revisar(base = 'origin/main', raiz = '.') {
  const cambiados = git(['diff', '--name-only', base, '--', 'js', 'css', '*.js', '*.css'], raiz)
    .split('\n').filter(Boolean).filter((f) => existsSync(posix.join(raiz, f)));
  const enBase = new Set(git(['ls-tree', '-r', '--name-only', base], raiz).split('\n'));
  const textosBase = archivosConReferencias(raiz).filter((f) => enBase.has(f))
    .map((f) => git(['show', `${base}:${f}`], raiz));
  const textosAhora = archivosConReferencias(raiz).map((f) => readFileSync(posix.join(raiz, f), 'utf8'));
  return sinSubirVersion(cambiados, referencias(textosBase), referencias(textosAhora));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const base = process.argv[2] || 'origin/main';
  const malos = revisar(base);
  if (malos.length) {
    console.log(`Cambiaron sin subir su ?v= (frente a ${base}):`);
    for (const m of malos) console.log(`  ${m.archivo}  (sigue en ?v=${m.version})`);
    process.exit(1);
  }
  console.log(`version-cambia: todo archivo cambiado frente a ${base} tiene ?v= nueva`);
}
