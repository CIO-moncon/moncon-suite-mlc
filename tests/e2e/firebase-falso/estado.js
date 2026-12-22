// Estado compartido del SDK falso: datos de prueba y registro de escrituras.
const g = globalThis;
g.__monconDatos = g.__monconDatos || {};
g.__monconEscrituras = g.__monconEscrituras || [];
export const datos = () => g.__monconDatos;
export function registrar(op, path, valor) { g.__monconEscrituras.push({ op, path, valor: valor === undefined ? null : valor }); }
