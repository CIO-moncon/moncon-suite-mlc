// arbol-activos.js — Página Árbol de activos (solo lectura)
import { db, ref, get } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import { suscribirResumenEquipos } from './rtdb-lectura.js?v=2026-12-30v2';
import { renderChipSemaforo } from './umbrales-norma.js?v=2026-12-26r31';
import { construirArbol, filtrarArbol } from './arbol-activos-core.js?v=2026-12-30v2';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const estado = { activos: {}, resumen: {}, texto: '' };
const host = document.getElementById('arbolHost');
const total = document.getElementById('arbolTotal');
const buscador = document.getElementById('arbolBuscar');

function conteoTexto(c) {
  const partes = [];
  if (c.CRITICO) partes.push(`${c.CRITICO} crítico${c.CRITICO > 1 ? 's' : ''}`);
  if (c.ALERTA) partes.push(`${c.ALERTA} en alerta`);
  if (c.PRECAUCION) partes.push(`${c.PRECAUCION} en precaución`);
  return partes.join(' · ');
}

function render() {
  if (!host) return;
  const completo = construirArbol({ activos: estado.activos, resumen: estado.resumen });
  const arbol = filtrarArbol(completo, estado.texto);
  if (total) total.textContent = `${completo.totalEquipos} equipos en ${completo.areas.length} áreas`;
  if (!completo.totalEquipos) {
    host.innerHTML = '<p class="text-xs text-[var(--mp-text-muted)] py-6 text-center">Cargando equipos…</p>';
    return;
  }
  const abierto = Boolean(estado.texto);
  host.innerHTML = `
    <details open class="arbol-nodo">
      <summary class="arbol-fila font-bold"><i class="fa-solid fa-mountain text-[var(--mp-text-muted)]" aria-hidden="true"></i> ${esc(arbol.faena)} ${renderChipSemaforo(arbol.nivel)}</summary>
      <div class="arbol-hijos">
      ${arbol.areas.map((g) => `
        <details class="arbol-nodo"${abierto ? ' open' : ''}>
          <summary class="arbol-fila"><span class="font-semibold">${esc(g.area)}</span>
            <span class="text-[11px] text-[var(--mp-text-muted)] truncate">${esc(g.proceso)}</span>
            <span class="ml-auto flex items-center gap-2 shrink-0"><span class="text-[10px] text-[var(--mp-text-muted)]">${g.equipos.length} eq.${conteoTexto(g.conteo) ? ' · ' + esc(conteoTexto(g.conteo)) : ''}</span>${renderChipSemaforo(g.nivel)}</span>
          </summary>
          <div class="arbol-hijos">
          ${g.equipos.map((e) => {
            const fila = `<a href="./centro-operaciones.html?mh=${encodeURIComponent(e.mh)}" class="mono font-bold text-[var(--mp-accent-text)] hover:underline">${esc(e.mh)}</a>
              <span class="text-[11px] truncate">${esc(e.nombre)}</span>
              <span class="ml-auto flex items-center gap-2 shrink-0">${e.ultimaMedicion ? `<span class="text-[10px] text-[var(--mp-text-muted)] mono">${esc(e.ultimaMedicion)}</span>` : ''}${renderChipSemaforo(e.nivel)}</span>`;
            if (!e.componentes.length) return `<div class="arbol-fila arbol-hoja">${fila}</div>`;
            return `<details class="arbol-nodo"${abierto ? ' open' : ''}><summary class="arbol-fila">${fila}</summary>
              <div class="arbol-hijos">${e.componentes.map((c) => `<div class="arbol-fila arbol-hoja text-[11px]"><span>${esc(c.nombre)}</span><span class="ml-auto">${c.nivel !== 'SIN_DATO' ? renderChipSemaforo(c.nivel) : ''}</span></div>`).join('')}</div></details>`;
          }).join('')}
          </div>
        </details>`).join('') || '<p class="text-xs text-[var(--mp-text-muted)] py-4">Nada coincide con la búsqueda.</p>'}
      </div>
    </details>`;
}

let t = null;
const pedirRender = () => { clearTimeout(t); t = setTimeout(render, 60); };

buscador?.addEventListener('input', () => { estado.texto = buscador.value; pedirRender(); });

function iniciar() {
  suscribirResumenEquipos((r) => { estado.resumen = r || {}; pedirRender(); });
  get(ref(db, COL.activosCriticos || 'activos_criticos'))
    .then((snap) => { estado.activos = (snap && snap.val()) || {}; pedirRender(); })
    .catch((e) => console.warn('[Árbol de activos] activos_criticos:', e));
}

const q = new URLSearchParams(location.search).get('q');
if (q && buscador) { buscador.value = q; estado.texto = q; }
document.addEventListener('moncon-auth-ready', iniciar, { once: true });
if (window.MonconAuth && window.MonconAuth.user) iniciar();
render();
