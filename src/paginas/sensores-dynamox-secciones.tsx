// ============================================================================
// sensores-dynamox.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */


export function Contenido() {
  return (
    <>

    
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div id="kpiCardTotal" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-gray-300 dark:hover:border-gray-800 transition border-l-4 border-l-blue-600">
        <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 text-xs font-semibold">
          <span>Total instalados</span>{' '}
          <i className="fa-solid fa-tower-broadcast text-blue-700 dark:text-blue-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiTotal" className="mp-tabular text-2xl font-semibold text-gray-900 dark:text-gray-50 mt-1.5 mono">0</div>
        <div id="kpiTotalSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 equipos monitoreados · 0 batería &lt; 20%</div>
      </div>

      <div id="kpiCardEnLinea" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-emerald-500/60 transition border-l-4 border-l-emerald-500">
        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
          <span>En línea (con gateway)</span>{' '}
          <i className="fa-solid fa-wifi" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiEnLinea" className="mp-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5 mono">0</div>
        <div id="kpiEnLineaSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Sincronización automática vía Gateway</div>
      </div>

      <div id="kpiCardSinGateway" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-amber-400 transition border-l-4 border-l-amber-500">
        <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 text-xs font-semibold">
          <span>Sin gateway (manual)</span>{' '}
          <i className="fa-solid fa-mobile-screen-button" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiSinGateway" className="mp-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400 mt-1.5 mono">0</div>
        <div id="kpiSinGatewaySub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Requieren descarga en terreno (app)</div>
      </div>

      <div id="kpiCardCriticos" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-rose-500/60 transition border-l-4 border-l-rose-500">
        <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 text-xs font-semibold">
          <span>Críticos / desactualizados</span>{' '}
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiCriticos" className="mp-tabular text-2xl font-semibold text-rose-700 dark:text-rose-400 mt-1.5 mono">0</div>
        <div id="kpiCriticosSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">≥ 30 días sin sincronizar o sin fecha</div>
      </div>

      <div id="kpiCardAvance" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-indigo-400 transition border-l-4 border-l-indigo-500" title="Haz clic para ver el listado de equipos MH en ciclos que aún no tienen sensores Dynamox">
        <div className="flex items-center justify-between text-indigo-700 dark:text-indigo-400 text-xs font-semibold">
          <span>Avance planta (vs. ciclos)</span>{' '}
          <i className="fa-solid fa-microchip" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiAvance" className="mp-tabular text-2xl font-semibold text-indigo-700 dark:text-indigo-400 mt-1.5 mono">—</div>
        <div id="kpiAvanceSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Equipos MH en ciclos con Dynamox (aprox.)</div>
      </div>

      <div id="kpiCardEquiposCobertura" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-sky-500">
        <div className="flex items-center justify-between text-sky-700 dark:text-sky-400 text-xs font-semibold">
          <span>Cobertura equipos MH</span>{' '}
          <i className="fa-solid fa-industry" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiEquiposCobertura" className="mp-tabular text-2xl font-semibold text-sky-700 dark:text-sky-400 mt-1.5 mono">0 / 0</div>
        <div id="kpiEquiposCoberturaSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Equipos 100% en línea vs. con manuales</div>
      </div>

      <div id="kpiCardBaterias" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-orange-400 transition border-l-4 border-l-orange-500">
        <div className="flex items-center justify-between text-orange-700 dark:text-orange-400 text-xs font-semibold">
          <span>Salud de baterías</span>{' '}
          <i className="fa-solid fa-battery-three-quarters" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiBaterias" className="mp-tabular text-2xl font-semibold text-orange-700 dark:text-orange-400 mt-1.5 mono">—</div>
        <div id="kpiBateriasSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Sensores sanos (&gt;50%) vs. alerta</div>
      </div>

      <div id="kpiCardCumplimiento" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-teal-500">
        <div className="flex items-center justify-between text-teal-700 dark:text-teal-400 text-xs font-semibold">
          <span>Cumplimiento colecta</span>{' '}
          <i className="fa-solid fa-circle-check" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiCumplimiento" className="mp-tabular text-2xl font-semibold text-teal-700 dark:text-teal-400 mt-1.5 mono">—</div>
        <div id="kpiCumplimientoSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Al día (0–7d) vs. atención (8–15d)</div>
      </div>
    </section>

    
    <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300"><i className="fa-solid fa-layer-group text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Cobertura por área</h3>
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">En línea vs manual</span>{' '}
        </div>
        <div className="relative h-52 w-full">
          <canvas id="chartAreaCoverage"></canvas>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300"><i className="fa-solid fa-battery-three-quarters text-emerald-700 dark:text-emerald-400 mr-1.5" aria-hidden="true"></i>Salud de batería</h3>
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Distribución flota</span>{' '}
        </div>
        <div className="relative h-52 w-full">
          <canvas id="chartBatteryHealth"></canvas>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300"><i className="fa-solid fa-tower-broadcast text-sky-700 dark:text-sky-400 mr-1.5" aria-hidden="true"></i>Carga y estado de gateways</h3>
          <span id="gatewaysPanelBadge" className="text-xs font-semibold text-gray-600 dark:text-gray-400 mono">0 GW</span>{' '}
        </div>
        <div className="relative h-52 w-full">
          <canvas id="chartGatewaysLoad"></canvas>
        </div>
      </div>
    </section>

    
    <section id="gatewaysStatusSection" className="hidden rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-satellite-dish text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Monitoreo de gateways MLC
          {' '}</h3>
          <span id="gatewaysOnlineSummary" className="text-xs font-semibold text-gray-600 dark:text-gray-400"></span>{' '}
        </div>
        <span className="text-xs text-gray-600 dark:text-gray-400">Haz clic en un gateway para filtrar sus sensores</span>{' '}
      </div>
      <div id="gatewaysCardsGrid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2"></div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-gray-200 dark:border-gray-800 pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mr-1">
            <i className="fa-solid fa-bolt text-amber-700 dark:text-amber-400 mr-1" aria-hidden="true"></i>Planificación terreno:
          {' '}</span>{' '}

          <button id="quickSinGatewayBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-400/30 hover:border-amber-400">
            <i className="fa-solid fa-route" aria-hidden="true"></i>{' '}
            <span>Sin gateway + más desactualizados</span>{' '}
          </button>

          <button id="quickLowBatteryBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-400/30 hover:border-rose-400">
            <i className="fa-solid fa-battery-quarter" aria-hidden="true"></i>{' '}
            <span>Batería ≤ 50% / sin estado</span>{' '}
          </button>

          <button id="quickCriticosBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:border-rose-300">
            <i className="fa-solid fa-clock-rotate-left text-rose-700 dark:text-rose-400" aria-hidden="true"></i>{' '}
            <span>≥ 30 días sin sincronizar</span>{' '}
          </button>
        </div>

        <button id="clearFiltersBtn" type="button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">
          <i className="fa-solid fa-filter-circle-xmark" aria-hidden="true"></i>{' '}
          <span>Limpiar filtros</span>{' '}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        <div className="lg:col-span-2 relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 dark:text-gray-400 text-xs" aria-hidden="true"></i>{' '}
          <input type="text" id="searchInput" placeholder="Buscar por TAG (MH...), equipo, serie Dynamox, punto o gateway..." className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg pl-8 pr-3 py-2 text-xs text-gray-900 dark:text-gray-50 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950" />
        </div>

        <div>
          <select id="areaFilter" aria-label="Filtrar por área" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todas las áreas</option>
          </select>
        </div>

        <div>
          <select id="gatewayFilter" aria-label="Filtrar por gateway" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todos los gateways</option>
          </select>
        </div>

        <div>
          <select id="conexionFilter" aria-label="Filtrar por conexión" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Estado: todos</option>
            <option value="EN_LINEA">En línea (con gateway)</option>
            <option value="SIN_GATEWAY">Sin Gateway (Manual)</option>
            <option value="FUERA_DE_SERVICIO">Fuera de Servicio</option>
          </select>
        </div>

        <div>
          <select id="syncFilter" aria-label="Filtrar por sincronización" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Semáforo: todos</option>
            <option value="ROJO">Rojo (≥ 30 días / sin fecha)</option>
            <option value="AMBAR">Naranjo (15 a 29 días)</option>
            <option value="VERDE">Verde (0 a 7 días)</option>
          </select>
        </div>

        <div>
          <select id="sortFilter" aria-label="Ordenar sensores" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ATRASO_DESC">Orden: más desactualizados</option>
            <option value="ATRASO_ASC">Orden: sincronizados reciente</option>
            <option value="BATERIA_ASC">Orden: menor batería primero</option>
            <option value="TAG_ASC">Orden: TAG equipo (A-Z)</option>
            <option value="AREA_ASC">Orden: área planta</option>
          </select>
        </div>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-600 dark:text-gray-400 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Mostrando <strong id="visibleCount" className="text-gray-900 dark:text-gray-50 mono">0</strong> de <strong id="totalCount" className="text-gray-900 dark:text-gray-50 mono">0</strong> sensores</span>{' '}
          <span className="hidden md:inline text-gray-600 dark:text-gray-400">·</span>{' '}
          <span className="inline-flex items-center gap-1"><span className="mp-dot mp-dot--ok"></span> 0–7d (Al día) / &lt;15d</span>{' '}
          <span className="inline-flex items-center gap-1"><span className="mp-dot mp-dot--warn"></span> 15–29 días</span>{' '}
          <span className="inline-flex items-center gap-1"><span className="mp-dot mp-dot--crit"></span> ≥ 30 días / sin fecha</span>{' '}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button id="btnDeleteSelected" type="button" data-roles="administrador,analista" className="hidden px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white transition inline-flex items-center gap-1.5 shadow-xs">
            <i className="fa-solid fa-trash-can" aria-hidden="true"></i>{' '}
            <span id="btnDeleteSelectedLabel">Eliminar seleccionados (0)</span>{' '}
          </button>
          <button id="btnDeleteFiltered" type="button" data-roles="administrador,analista" className="hidden px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-400/10 hover:bg-rose-100 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-400/30 transition inline-flex items-center gap-1.5">
            <i className="fa-solid fa-trash-can" aria-hidden="true"></i>{' '}
            <span id="btnDeleteFilteredLabel">Eliminar filtrados (0)</span>{' '}
          </button>
          <span id="lastPackBadge" className="hidden text-xs font-semibold text-gray-600 dark:text-gray-400 bg-white dark:bg-gray-950 px-2.5 py-0.5 rounded-full border border-gray-200 dark:border-gray-800 mono"></span>{' '}
          <div id="syncStatusBadge" className="text-xs text-gray-600 dark:text-gray-400 font-medium flex items-center gap-1.5">
            <i className="fa-solid fa-circle-notch fa-spin text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
            <span>Conectando con Firebase…</span>{' '}
          </div>
        </div>
      </div>

      <div tabIndex={0} role="region" aria-label="Sensores Dynamox" className="tr-desplazable overflow-x-auto max-h-[650px]">
        <table className="w-full text-left border-collapse">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-3 pl-3 pr-1 w-8" data-roles="administrador,analista">
                <input type="checkbox" id="chkSelectAllSensors" aria-label="Seleccionar página actual" className="rounded-sm border-gray-300 dark:border-gray-800 cursor-pointer" />
              </th>
              <th className="py-3 px-3.5">Semáforo</th>
              <th className="py-3 px-3">Área / subárea</th>
              <th className="py-3 px-3">Equipo (TAG)</th>
              <th className="py-3 px-3">Sensor Dynamox</th>
              <th className="py-3 px-3">Punto Medición</th>
              <th className="py-3 px-3">Conexión / gateway</th>
              <th className="py-3 px-3 text-center">Última descarga</th>
              <th className="py-3 px-3 text-center">Batería</th>
              <th className="py-3 px-3">Observaciones</th>
              <th className="py-3 px-3 text-right" data-roles="administrador,analista">Acciones</th>
            </tr>
          </thead>
          <tbody id="sensorsTableBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
            <tr>
              <td colSpan={10} className="py-12 text-center text-gray-600 dark:text-gray-400">
                <i className="fa-solid fa-circle-notch fa-spin mr-2 text-sky-700 dark:text-sky-400" aria-hidden="true"></i>Cargando inventario de sensores Dynamox…
              {' '}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

  
    </>
  );
}

export function Modales() {
  return (
    <>

  
  <div id="sensorModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="sensorModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Inventario Dynamox</p>
          <h2 id="sensorModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Nuevo Sensor Dynamox</h2>
        </div>
        <button type="button" data-close-modal="sensorModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <form id="sensorForm" className="mt-4 space-y-4" autoComplete="off">
        <input type="hidden" id="fRecordKey" />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="fTagEquipo" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">TAG Equipo *</label>
            <input id="fTagEquipo" list="equiposDatalist" type="text" required placeholder="Ej. MH2702" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
            <datalist id="equiposDatalist"></datalist>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="fNombreEquipo" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Nombre equipo *</label>
            <input id="fNombreEquipo" type="text" required placeholder="Ej. Correa Transportadora 2702 / Chancador Primario" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="fArea" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Área *</label>
            <select id="fArea" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="">Seleccionar área…</option>
            </select>
          </div>
          <div>
            <label htmlFor="fSubArea" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Subárea</label>
            <input id="fSubArea" type="text" placeholder="Ej. Cabeza Motriz / Polea Cola / Chancado 2°" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="fIdSensor" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">ID / Serie Sensor *</label>
            <input id="fIdSensor" type="text" required placeholder="Ej. DYN-9A4F2C" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          </div>
          <div>
            <label htmlFor="fModeloSensor" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Modelo sensor</label>
            <input id="fModeloSensor" list="modelosDatalist" type="text" placeholder="Ej. DynaLogger TcA+" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
            <datalist id="modelosDatalist">
              <option value="DynaLogger TcA+"></option>
              <option value="DynaLogger HF+"></option>
              <option value="DynaLogger AS"></option>
              <option value="DynaLogger TcAg"></option>
            </datalist>
          </div>
          <div>
            <label htmlFor="fPuntoMedicion" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Punto de medición *</label>
            <input id="fPuntoMedicion" type="text" required placeholder="Ej. Motor Lado Acoplo / Reductor Alta" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="fEstadoConexion" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Estado conexión *</label>
            <select id="fEstadoConexion" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="EN_LINEA">En línea (con gateway)</option>
              <option value="SIN_GATEWAY">Sin gateway (descarga manual)</option>
              <option value="FUERA_DE_SERVICIO">Fuera de Servicio</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="fGatewayAsociado" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Gateway Asociado</label>
            <input id="fGatewayAsociado" type="text" placeholder="Ej. GW-AR52-SalaElec o N/A" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="fFechaUltimaDescarga" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Fecha última descarga</label>
            <div className="flex items-center gap-2">
              <input id="fFechaUltimaDescarga" type="date" className="flex-1 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
              <button id="btnSetDateToday" type="button" className="px-3 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition">Hoy</button>
            </div>
          </div>
          <div>
            <label htmlFor="fNivelBateria" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Nivel de batería (%)</label>
            <input id="fNivelBateria" type="number" min="0" max="100" step="1" placeholder="Ej. 85" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div>
          <label htmlFor="fObservaciones" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Observaciones</label>
          <textarea id="fObservaciones" rows={2} placeholder="Acceso con jaula, requiere escalera, antena obstruida, cambio de pila programado..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500"></textarea>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" data-close-modal="sensorModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg">
            <i className="fa-solid fa-floppy-disk mr-1.5" aria-hidden="true"></i>Guardar sensor
          {' '}</button>
        </div>
      </form>
    </div>
  </div>

  
  <div id="mappingModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="mappingModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Importación directa Dynamox</p>
          <h2 id="mappingModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Confirmar mapeo de columnas</h2>
          <p id="mappingFileInfo" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" data-close-modal="mappingModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="mt-4 space-y-4">
        <div className="rounded-lg bg-sky-50 dark:bg-sky-400/10 border border-sky-200 dark:border-sky-400/30 p-3 text-xs text-gray-700 dark:text-gray-300">
          <p className="font-semibold text-sky-800 dark:text-sky-300"><i className="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>Columnas auto-detectadas desde tu archivo:</p>
          <p className="text-xs text-gray-700 dark:text-gray-300 mt-0.5">{' '}
            Revisa que cada campo corresponda a la columna correcta del Excel de Dynamox. Si guardas este mapeo, las próximas cargas con el mismo formato se importarán automáticamente sin preguntar.
            {' '}<strong>Regla automática:</strong> Gateway con valor → <code>EN_LINEA</code>; Gateway vacío/N/A → <code>SIN_GATEWAY</code>.
          {' '}</p>
        </div>

        <div id="mappingFieldsGrid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"></div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="mappingPreviewSummary" className="text-xs font-semibold text-gray-900 dark:text-gray-50"></p>
            <p id="mappingPreviewWarnings" className="text-xs text-amber-700 dark:text-amber-400 font-semibold"></p>
          </div>
          <div tabIndex={0} role="region" aria-label="Vista previa del mapeo" className="tr-desplazable overflow-x-auto max-h-56 border border-gray-200 dark:border-gray-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 uppercase">
                <tr>
                  <th className="py-2 px-2.5">Upsert</th>
                  <th className="py-2 px-2.5">ID Sensor</th>
                  <th className="py-2 px-2.5">TAG / Equipo</th>
                  <th className="py-2 px-2.5">Área</th>
                  <th className="py-2 px-2.5">Punto</th>
                  <th className="py-2 px-2.5">Estado auto</th>
                  <th className="py-2 px-2.5">Gateway</th>
                  <th className="py-2 px-2.5">Últ. Desc.</th>
                  <th className="py-2 px-2.5">Bat.</th>
                </tr>
              </thead>
              <tbody id="mappingPreviewBody" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
            </table>
          </div>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
            <input id="rememberMappingCheck" type="checkbox" defaultChecked className="rounded-sm border-gray-300 dark:border-gray-800 text-blue-700 dark:text-blue-400 focus:ring-blue-500" />
            <span>Guardar este mapeo en este navegador para próximas cargas automáticas</span>{' '}
          </label>
          <div className="flex items-center gap-2">
            <button type="button" data-close-modal="mappingModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
            <button id="btnConfirmImport" type="button" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg">
              <i className="fa-solid fa-cloud-arrow-up mr-1.5" aria-hidden="true"></i>Importar / actualizar en Firebase
            {' '}</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  
  <div id="packImportModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="packImportModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-5xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Cruce automático Multi-Archivo</p>
          <h2 id="packImportModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Pack de reportes Dynamox detectado</h2>
          <p id="packImportSubtitle" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" data-close-modal="packImportModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="mt-4 space-y-4">
        
        <div id="packFilesChecklist" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"></div>

        
        <div id="packGatewaysBox" className="hidden rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 p-3 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-gray-900 dark:text-gray-50"><i className="fa-solid fa-tower-broadcast text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Estado de gateways</span>{' '}
            <span id="packGatewaysSummary" className="font-semibold text-gray-700 dark:text-gray-300 mono text-xs"></span>{' '}
          </div>
          <div id="packGatewaysOfflineList" className="text-xs text-rose-700 dark:text-rose-400 font-medium"></div>
        </div>

        
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="packPreviewSummary" className="text-xs font-semibold text-gray-900 dark:text-gray-50"></p>
            <p id="packPreviewWarnings" className="text-xs text-amber-700 dark:text-amber-400 font-semibold"></p>
          </div>
          <div tabIndex={0} role="region" aria-label="Vista previa del paquete" className="tr-desplazable overflow-x-auto max-h-64 border border-gray-200 dark:border-gray-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 uppercase sticky top-0">
                <tr>
                  <th className="py-2 px-2.5">Upsert</th>
                  <th className="py-2 px-2.5">ID Sensor</th>
                  <th className="py-2 px-2.5">TAG / Equipo</th>
                  <th className="py-2 px-2.5">Área</th>
                  <th className="py-2 px-2.5">Punto</th>
                  <th className="py-2 px-2.5">Estado auto</th>
                  <th className="py-2 px-2.5">Gateway</th>
                  <th className="py-2 px-2.5">Últ. Desc.</th>
                  <th className="py-2 px-2.5">Bat.</th>
                </tr>
              </thead>
              <tbody id="packPreviewBody" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
            </table>
          </div>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            <i className="fa-solid fa-shield-halved text-emerald-700 dark:text-emerald-400 mr-1" aria-hidden="true"></i>{' '}
            Regla MH activa: equipos no-MH (ej. pruebas) y puntos sin sensor instalado (<code className="mono">sensorized=False</code>) se omiten automáticamente.
          {' '}</p>
          <div className="flex items-center gap-2">
            <button type="button" data-close-modal="packImportModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
            <button id="btnConfirmPackImport" type="button" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg">
              <i className="fa-solid fa-cloud-arrow-up mr-1.5" aria-hidden="true"></i>Importar pack en Firebase
            {' '}</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  
  <div id="gapModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="gapModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-700 dark:text-indigo-400">Planificación de expansión</p>
          <h2 id="gapModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Brecha vs. ciclos · equipos MH sin Dynamox</h2>
          <p id="gapModalSubtitle" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" data-close-modal="gapModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>
      <div className="mt-4 space-y-3">
        <input type="text" id="gapSearchInput" placeholder="Filtrar por área (ej. AREA 52) o TAG (ej. MH2701)..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-indigo-500" />
        <div id="gapModalBody" className="space-y-3 max-h-[58vh] overflow-y-auto pr-1"></div>
      </div>
    </div>
  </div>

  
  

    </>
  );
}
