// Estado compartido del SDK falso PARA MEDIR: cada nodo raíz se baja (XHR síncrono) y se parsea
// la primera vez que la página lo lee, así el costo de recibir datos queda en la página y solo
// para los nodos que usa (como el SDK real, aunque éste solo recibe lo que pide la consulta).
const g = globalThis;
const cache = {};
g.__monconDatos = g.__monconDatos || new Proxy(cache, {
  get(t, k) { if (typeof k !== 'string') return t[k]; if (!(k in t)) { try { const x = new XMLHttpRequest(); x.open('GET', '/__datos/' + encodeURIComponent(k) + '.json', false); x.send(); t[k] = x.status === 200 ? JSON.parse(x.responseText) : undefined; } catch { t[k] = undefined; } } return t[k]; },
  has(t, k) { return this.get(t, k) !== undefined; }
});
g.__monconEscrituras = g.__monconEscrituras || [];
export const datos = () => g.__monconDatos;
export function registrar(op, path, valor) { g.__monconEscrituras.push({ op, path, valor: valor === undefined ? null : valor }); }
