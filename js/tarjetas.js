// ============================================================================
// js/tarjetas.js — Etapa 4: Biblioteca única de tarjetas (sin framework)
// ----------------------------------------------------------------------------
// 5 tipos de tarjetas reutilizables en toda la suite y en el chat de Pancha:
//   1. KPI: cifra monoespaciada tabular, etiqueta, tendencia y hora.
//   2. Equipo: MH, área, zona ISO, última medición y enlace "Ver 360°".
//   3. Tabla compacta ordenable.
//   4. Propuesta: antes/después, norma, Aprobar → Aplicando… → Aplicado / Descartar.
//   5. Resumen plegable.
// ============================================================================

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function claseSeveridad(sev) {
  const s = String(sev || '').toUpperCase();
  if (s === 'CRITICO' || s === 'CRITICA' || s === 'D') return 'crit';
  if (s === 'ALERTA' || s === 'ALTA' || s === 'WARN' || s === 'C') return 'warn';
  if (s === 'NORMAL' || s === 'OK' || s === 'A' || s === 'B') return 'ok';
  return 'info';
}

export function crearTarjetaKpi({
  id = '',
  titulo = 'KPI',
  valor = '—',
  unidad = '',
  tendencia = '',
  sub = '',
  severidad = 'info',
  actualizado = ''
} = {}) {
  const sev = claseSeveridad(severidad);
  const el = document.createElement('article');
  el.className = `dia-tarjeta dia-tarjeta--${sev}`;
  if (id) el.dataset.tarjetaId = id;
  el.innerHTML = `
    <div class="dia-tarjeta__head">
      <h3 class="dia-tarjeta__titulo">${esc(titulo)}</h3>
      ${actualizado ? `<span class="dia-tarjeta__hora">${esc(actualizado)}</span>` : ''}
    </div>
    <div class="dia-tarjeta__valor">
      <span>${esc(valor)}</span>${unidad ? `<span style="font-size:0.85rem;font-weight:600;margin-left:0.25rem">${esc(unidad)}</span>` : ''}
    </div>
    ${tendencia ? `<div class="dia-tarjeta__sub"><span class="dia-tarjeta__badge dia-tarjeta__badge--${sev}">${esc(tendencia)}</span></div>` : ''}
    ${sub ? `<p class="dia-tarjeta__sub">${esc(sub)}</p>` : ''}
  `;
  return el;
}

export function crearTarjetaEquipo({
  mh = 'MH—',
  area = '—',
  zonaIso = 'S/D',
  ultimaMedicion = 'Sin datos',
  descripcion = '',
  severidad = 'info',
  href360 = ''
} = {}) {
  const sev = claseSeveridad(severidad);
  const url = href360 || `./centro-operaciones.html?mh=${encodeURIComponent(mh)}`;
  const el = document.createElement('article');
  el.className = `dia-tarjeta dia-tarjeta--${sev}`;
  el.innerHTML = `
    <div class="dia-tarjeta__head">
      <span class="dia-cifra-mono" style="font-size:1rem;font-weight:800">${esc(mh)}</span>
      <span class="dia-tarjeta__badge dia-tarjeta__badge--${sev}">Zona ${esc(zonaIso)}</span>
    </div>
    <p class="dia-tarjeta__sub" style="margin-top:0">${esc(area)}${descripcion ? ` · ${esc(descripcion)}` : ''}</p>
    <p class="dia-tarjeta__sub">Última medición: <span class="dia-cifra-mono">${esc(ultimaMedicion)}</span></p>
    <div class="dia-tarjeta__acciones">
      <a class="dia-btn dia-btn--primario" href="${esc(url)}">Ver 360°</a>
    </div>
  `;
  return el;
}

export function crearTarjetaTablaCompacta({
  titulo = 'Detalle',
  columnas = [],
  filas = []
} = {}) {
  let sortIdx = -1;
  let sortAsc = true;

  const el = document.createElement('article');
  el.className = 'dia-tarjeta';
  el.setAttribute('data-zona-datos', 'neutra');

  const render = () => {
    const data = filas.slice();
    if (sortIdx >= 0) {
      data.sort((a, b) => {
        const va = a[sortIdx] ?? '';
        const vb = b[sortIdx] ?? '';
        const na = Number(va);
        const nb = Number(vb);
        const cmp = (Number.isFinite(na) && Number.isFinite(nb))
          ? na - nb
          : String(va).localeCompare(String(vb), 'es');
        return sortAsc ? cmp : -cmp;
      });
    }

    el.innerHTML = `
      <div class="dia-tarjeta__head">
        <h3 class="dia-tarjeta__titulo">${esc(titulo)}</h3>
        <span class="dia-tarjeta__hora">${data.length} fila(s)</span>
      </div>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:0.75rem">
          <thead>
            <tr>
              ${columnas.map((c, i) => `
                <th style="text-align:left;padding:0.45rem 0.5rem;border-bottom:1px solid var(--dia-glass-border)">
                  <button type="button" data-sort-col="${i}" style="font-weight:700;background:none;border:0;color:inherit;cursor:pointer;padding:0">
                    ${esc(c)}${sortIdx === i ? (sortAsc ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${data.map((fila) => `
              <tr>
                ${fila.map((celda) => `<td class="dia-cifra-mono" style="padding:0.4rem 0.5rem;border-bottom:1px solid var(--dia-glass-border)">${esc(celda)}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    el.querySelectorAll('[data-sort-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sortCol);
        if (sortIdx === idx) sortAsc = !sortAsc;
        else { sortIdx = idx; sortAsc = true; }
        render();
      });
    });
  };

  render();
  return el;
}

export function crearTarjetaPropuesta({
  id = '',
  titulo = 'Propuesta',
  antes = '—',
  despues = '—',
  norma = '',
  severidad = 'warn',
  onAprobar = null,
  onDescartar = null
} = {}) {
  const sev = claseSeveridad(severidad);
  const el = document.createElement('article');
  el.className = `dia-tarjeta dia-tarjeta--${sev}`;
  if (id) el.dataset.propuestaId = id;

  el.innerHTML = `
    <div class="dia-tarjeta__head">
      <h3 class="dia-tarjeta__titulo">${esc(titulo)}</h3>
      ${norma ? `<span class="dia-tarjeta__badge dia-tarjeta__badge--${sev}">${esc(norma)}</span>` : ''}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;font-size:0.75rem">
      <div><strong>Antes:</strong><div class="dia-cifra-mono">${esc(antes)}</div></div>
      <div><strong>Después:</strong><div class="dia-cifra-mono">${esc(despues)}</div></div>
    </div>
    <div class="dia-tarjeta__acciones">
      <button type="button" class="dia-btn dia-btn--aprobar" data-accion="aprobar">Aprobar</button>
      <button type="button" class="dia-btn dia-btn--descartar" data-accion="descartar">Descartar</button>
      <span data-estado-propuesta class="dia-tarjeta__hora" style="align-self:center"></span>
    </div>
  `;

  const btnOk = el.querySelector('[data-accion="aprobar"]');
  const btnNo = el.querySelector('[data-accion="descartar"]');
  const statusEl = el.querySelector('[data-estado-propuesta]');

  btnOk?.addEventListener('click', async () => {
    btnOk.disabled = true;
    btnNo.disabled = true;
    btnOk.textContent = 'Aplicando…';
    try {
      if (typeof onAprobar === 'function') await onAprobar(id);
      btnOk.textContent = 'Aplicado';
      if (statusEl) statusEl.textContent = 'Confirmado';
    } catch (err) {
      btnOk.disabled = false;
      btnNo.disabled = false;
      btnOk.textContent = 'Aprobar';
      if (statusEl) statusEl.textContent = `Error: ${err?.message || err}`;
    }
  });

  btnNo?.addEventListener('click', async () => {
    btnOk.disabled = true;
    btnNo.disabled = true;
    try {
      if (typeof onDescartar === 'function') await onDescartar(id);
      if (statusEl) statusEl.textContent = 'Descartada';
      el.style.opacity = '0.6';
    } catch (err) {
      btnOk.disabled = false;
      btnNo.disabled = false;
      if (statusEl) statusEl.textContent = `Error: ${err?.message || err}`;
    }
  });

  return el;
}

export function crearResumenPlegable({
  titulo = 'Resumen',
  resumen = '',
  contenidoHtml = '',
  abierto = false
} = {}) {
  const details = document.createElement('details');
  details.className = 'dia-tarjeta';
  details.open = Boolean(abierto);
  details.innerHTML = `
    <summary style="cursor:pointer;font-weight:700;font-size:0.875rem;list-style-position:inside">
      ${esc(titulo)}${resumen ? ` — <span style="font-weight:500;color:var(--dia-text-muted)">${esc(resumen)}</span>` : ''}
    </summary>
    <div style="margin-top:0.75rem;font-size:0.8125rem">${contenidoHtml}</div>
  `;
  return details;
}

if (typeof window !== 'undefined') {
  window.MonconTarjetas = {
    crearTarjetaKpi,
    crearTarjetaEquipo,
    crearTarjetaTablaCompacta,
    crearTarjetaPropuesta,
    crearResumenPlegable
  };
}
