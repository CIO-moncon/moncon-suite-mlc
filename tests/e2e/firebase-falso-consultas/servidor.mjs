// Lado servidor del Firebase falso PARA MEDIR: aplica la consulta en Node (como el servidor de la RTDB)
// y la página solo recibe y parsea el resultado (como el SDK real).
const limpiar = (p) => String(p || '').replace(/^\/+|\/+$/g, '');
const tipoOrden = (v) => (v === null || v === undefined ? 0 : v === false ? 1 : v === true ? 2 : typeof v === 'number' ? 3 : typeof v === 'string' ? 4 : 5);
function cmp(a, b) { const ta = tipoOrden(a), tb = tipoOrden(b); if (ta !== tb) return ta - tb; if (ta === 3 || ta === 4) return a < b ? -1 : a > b ? 1 : 0; return 0; }
function aplicar(valor, cons) {
  if (!cons.length || !valor || typeof valor !== 'object') return valor;
  let orden = { t: 'key' }; let lim = null; const filtros = [];
  for (const c of cons) { if (c.t === 'order') orden = c; else if (c.t === 'limit') lim = c; else filtros.push(c); }
  const val = (k) => orden.o === 'child' ? (valor[k] && typeof valor[k] === 'object' ? valor[k][orden.campo] : undefined) : orden.o === 'value' ? valor[k] : k;
  let ks = Object.keys(valor).sort((a, b) => { const r = orden.o === 'key' || !orden.o ? (a < b ? -1 : a > b ? 1 : 0) : cmp(val(a), val(b)); return r || (a < b ? -1 : a > b ? 1 : 0); });
  for (const f of filtros) ks = ks.filter((k) => { const v = val(k); const r = cmp(v, f.v);
    if (f.t === 'equalTo') return r === 0; if (f.t === 'startAt') return r >= 0; if (f.t === 'startAfter') return r > 0; if (f.t === 'endAt') return r <= 0; if (f.t === 'endBefore') return r < 0; return true; });
  if (lim) ks = lim.ult ? ks.slice(-lim.n) : ks.slice(0, lim.n);
  const out = {}; for (const k of ks) out[k] = valor[k]; return out;
}

export function consulta(D, path, cons) {
  let n = D; for (const k of limpiar(path).split('/').filter(Boolean)) { if (n == null || typeof n !== 'object') { n = null; break; } n = n[k]; }
  if (n === undefined) n = null;
  let v = aplicar(n, cons || []);
  if (v && typeof v === 'object' && !Object.keys(v).length && (cons || []).length) v = null;
  return JSON.stringify(v ?? null);
}
