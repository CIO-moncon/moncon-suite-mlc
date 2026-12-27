// Redirige js/firebase-config.js (CDN de Google) al Firebase falso de la prueba.
export async function resolve(especificador, contexto, siguiente) {
  if (/(^|\/)firebase-config\.js(\?.*)?$/.test(especificador)) {
    return { url: new URL('./firebase-falso.mjs', import.meta.url).href, shortCircuit: true };
  }
  return siguiente(especificador, contexto);
}
