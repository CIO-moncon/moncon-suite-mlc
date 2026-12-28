// =============================================================================
// progreso-carga.js — Aviso de carga de Excel (estilo Gmail)
// -----------------------------------------------------------------------------
// Barra animada arriba de la pantalla + tarjeta abajo con el paso actual.
// Al terminar: check verde y "De 1.500 registros leídos se agregaron 20 nuevos".
// Estilos en línea (no dependen del CSS compilado).
// =============================================================================

const fmt = (n) => Number(n || 0).toLocaleString('es-CL');

function asegurarEstilos() {
  if (document.getElementById('monconProgresoEstilos')) return;
  const st = document.createElement('style');
  st.id = 'monconProgresoEstilos';
  st.textContent = `
    @keyframes monconBarra { 0% { left: -40%; width: 40%; } 50% { width: 30%; } 100% { left: 100%; width: 40%; } }
    @keyframes monconGiro { to { transform: rotate(360deg); } }
    @keyframes monconEntra { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) {
      #monconProgresoBarra span, #monconProgresoCard [data-giro] { animation-duration: 3s !important; }
    }`;
  document.head.appendChild(st);
}

/**
 * Inicia el aviso. Devuelve { paso(texto, fraccion), terminar(resumen), error(msg), cerrar() }.
 * `fraccion` (0..1) muestra una barra determinada; sin ella, la barra corre sola.
 */
const EMBEBIDO = typeof window !== 'undefined' && window.parent !== window && /[?&]embebido=1\b/.test(String(location.search || ''));

/** Dentro de Importar (marco invisible) el aviso se dibuja en la página Importar, no aquí. */
function progresoHaciaPadre(titulo) {
  const enviar = (accion, datos = {}) => {
    try { window.parent.postMessage({ fuente: 'moncon-embebido', tipo: 'progreso', accion, titulo, ...datos }, location.origin); } catch { /* sin padre */ }
  };
  enviar('inicio');
  return {
    paso: (texto, fraccion) => enviar('paso', { texto, fraccion }),
    terminar: (resumen = {}) => enviar('terminar', { resumen }),
    cancelado: (texto) => enviar('cancelado', { texto }),
    error: (texto) => enviar('error', { texto }),
    cerrar: () => enviar('cerrar')
  };
}

export function iniciarProgreso(titulo = 'Cargando datos') {
  if (EMBEBIDO) return progresoHaciaPadre(titulo);
  asegurarEstilos();
  document.getElementById('monconProgresoBarra')?.remove();
  document.getElementById('monconProgresoCard')?.remove();

  const barra = document.createElement('div');
  barra.id = 'monconProgresoBarra';
  barra.setAttribute('aria-hidden', 'true');
  barra.style.cssText = 'position:fixed;top:0;left:0;right:0;height:4px;z-index:10000;background:rgba(37,99,235,.15);overflow:hidden;';
  const corre = document.createElement('span');
  corre.style.cssText = 'position:absolute;top:0;bottom:0;left:-40%;width:40%;background:#2563eb;border-radius:2px;animation:monconBarra 1.1s ease-in-out infinite;';
  barra.appendChild(corre);

  const card = document.createElement('div');
  card.id = 'monconProgresoCard';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;min-width:300px;max-width:min(92vw,520px);background:var(--mp-surface-elevated,#111827);color:var(--mp-text,#f9fafb);border:1px solid var(--mp-border,#1f2937);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.22);padding:12px 16px;display:flex;gap:12px;align-items:center;font-size:13px;animation:monconEntra .2s ease-out;';
  card.innerHTML = `
    <span data-icono style="flex:none;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;">
      <span data-giro style="width:18px;height:18px;border:2.5px solid var(--mp-border,rgba(156,163,175,.35));border-top-color:#2563eb;border-radius:50%;animation:monconGiro .8s linear infinite;"></span>
    </span>
    <div style="flex:1;min-width:0;">
      <div data-titulo style="font-weight:600;"></div>
      <div data-texto style="color:var(--mp-text-muted,#9ca3af);margin-top:2px;"></div>
    </div>
    <button type="button" data-cerrar aria-label="Cerrar" style="flex:none;background:none;border:0;color:var(--mp-text-muted,#9ca3af);font-size:18px;cursor:pointer;display:none;">×</button>`;
  card.querySelector('[data-titulo]').textContent = titulo;
  card.querySelector('[data-texto]').textContent = 'Leyendo archivo…';
  document.body.appendChild(barra);
  document.body.appendChild(card);

  let timer = null;
  const cerrar = () => { clearTimeout(timer); barra.remove(); card.remove(); };
  card.querySelector('[data-cerrar]').addEventListener('click', cerrar);

  const fin = (color, icono, tituloFin, texto, ms) => {
    barra.remove();
    const ico = card.querySelector('[data-icono]');
    ico.innerHTML = `<span style="width:22px;height:22px;border-radius:50%;background:${color};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:13px;">${icono}</span>`;
    card.querySelector('[data-titulo]').textContent = tituloFin;
    card.querySelector('[data-texto]').textContent = texto;
    card.querySelector('[data-cerrar]').style.display = 'inline';
    clearTimeout(timer);
    timer = setTimeout(cerrar, ms);
  };

  return {
    paso(texto, fraccion) {
      if (!card.isConnected) return;
      card.querySelector('[data-texto]').textContent = texto;
      if (typeof fraccion === 'number' && isFinite(fraccion)) {
        const pct = Math.max(2, Math.min(100, Math.round(fraccion * 100)));
        corre.style.animation = 'none';
        corre.style.left = '0';
        corre.style.width = `${pct}%`;
        corre.style.transition = 'width .25s ease';
      }
    },
    /** resumen: { leidos, nuevos, actualizados, yaEstaban, unidad, extra } */
    terminar({ leidos = 0, nuevos = 0, actualizados = 0, yaEstaban = 0, unidad = 'registros', extra = '', texto: textoFijo = '' } = {}) {
      if (textoFijo) { fin('#16a34a', '✓', 'Carga lista', textoFijo, 9000); return; }
      let texto;
      const fem = /(as|nes)$/i.test(unidad); // muestras, mediciones → femenino
      const o = fem ? 'a' : 'o';
      if (!nuevos && !actualizados) texto = `De ${fmt(leidos)} ${unidad} leíd${o}s, no hay nada nuevo: ya estaban tod${o}s.`;
      else {
        texto = `De ${fmt(leidos)} ${unidad} leíd${o}s se agregaron ${fmt(nuevos)} nuev${o}s`;
        if (actualizados) texto += ` y se actualizaron ${fmt(actualizados)}`;
        if (yaEstaban) texto += ` (${fmt(yaEstaban)} ya estaban)`;
        texto += '.';
      }
      if (extra) texto += ` ${extra}`;
      fin('#16a34a', '✓', 'Carga lista', texto, 9000);
    },
    cancelado(texto = 'No se guardó nada.') { fin('#64748b', '–', 'Carga cancelada', texto, 4000); },
    error(texto) { fin('#dc2626', '!', 'No se pudo cargar', texto, 12000); },
    cerrar
  };
}
