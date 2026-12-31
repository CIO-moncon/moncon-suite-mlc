// ============================================================================
// ciclos.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */
const w = window as any;

export function Contenido() {
  return (
    <>

    
    <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
      <div onClick={() => w.setQuickStatus('ALL')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-gray-300 dark:hover:border-gray-800 transition">
        <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 text-xs font-medium">
          <span>Total activos</span>{' '}
          <i className="fa-solid fa-gears text-gray-600 dark:text-gray-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiTotal" className="mp-tabular text-2xl font-semibold text-gray-900 dark:text-gray-50 mt-1.5 mono">0</div>
        <div id="kpiRecordsSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">1.380 registros históricos</div>
      </div>

      <div onClick={() => w.setQuickStatus('VENCIDO')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-rose-500/60 transition border-l-4 border-l-rose-500">
        <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 text-xs font-semibold">
          <span>Ciclo vencido</span>{' '}
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiVencidos" className="mp-tabular text-2xl font-semibold text-rose-700 dark:text-rose-400 mt-1.5 mono">0</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Superaron su ciclo asignado</div>
      </div>

      <div onClick={() => w.setQuickStatus('PROXIMO')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-amber-400 transition border-l-4 border-l-amber-500">
        <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 text-xs font-semibold">
          <span>Próximos (≤ 7 días)</span>{' '}
          <i className="fa-solid fa-clock" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiProximos" className="mp-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400 mt-1.5 mono">0</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Acercándose a medición</div>
      </div>

      <div onClick={() => w.setQuickStatus('SEGUIMIENTO')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-purple-300/60 transition border-l-4 border-l-purple-500">
        <div className="flex items-center justify-between text-purple-700 dark:text-purple-400 text-xs font-semibold">
          <span>En seguimiento</span>{' '}
          <i className="fa-solid fa-crosshairs" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiSeguimiento" className="mp-tabular text-2xl font-semibold text-purple-700 dark:text-purple-400 mt-1.5 mono">0</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Ciclo modificado ≠ 28D</div>
      </div>

      <div onClick={() => w.setQuickStatus('ALDIA')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-emerald-500/60 transition border-l-4 border-l-emerald-500">
        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
          <span>Al día (&gt; 7 días)</span>{' '}
          <i className="fa-solid fa-circle-check" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiAlDia" className="mp-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5 mono">0</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Dentro de ventana normal</div>
      </div>

      <div onClick={() => w.setQuickStatus('FUERA_DE_LINEA')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-gray-300 dark:hover:border-gray-800 transition border-l-4 border-l-slate-500">
        <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 text-xs font-semibold">
          <span>Stand by / F/S</span>{' '}
          <i className="fa-solid fa-power-off" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiFueraLinea" className="mp-tabular text-2xl font-semibold text-gray-600 dark:text-gray-400 mt-1.5 mono">0</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Fuera de línea (plomo)</div>
      </div>
    </section>

    
    <div id="ciclosSeguimientosRadar" className="hidden"></div>

    <section id="areaComplianceSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
            <span>Cumplimiento del ciclo vigente por área real (cruce en vivo con terreno)</span>{' '}
          </h2>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{' '}
            Sincronizado automáticamente con <strong>Activos críticos</strong>, <strong>Informes OM</strong> y <strong>Sensores Dynamox</strong>. Haz clic en un área para filtrar la tabla.
          {' '}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span id="globalCyclePctBadge" className="px-2.5 py-1 rounded-full font-semibold mp-tabular bg-emerald-50 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30">0% cumplimiento global</span>{' '}
          <span id="globalCycleBreakdownBadge" className="px-2.5 py-1 rounded-full font-semibold mp-tabular bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800">0 Medidos · 0 pendientes · 0 no medidos</span>{' '}
        </div>
      </div>

      <div id="areaComplianceGrid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        <div className="text-xs text-gray-600 dark:text-gray-400 py-4">Sincronizando áreas reales desde Firebase…</div>
      </div>
    </section>

    
    <section className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 border-l-4 border-l-rose-500 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">Semanas de backlog (base 40 eq./sem)</div>
            <div id="kpiBacklogWeeks" className="text-xl font-semibold text-rose-700 dark:text-rose-400 mono mt-0.5">—</div>
            <div id="kpiBacklogSub" className="text-xs text-gray-600 dark:text-gray-400">Vencidos activos ÷ capacidad semanal</div>
          </div>
                  </div>

        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 border-l-4 border-l-slate-400 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">Cumplimiento en seguimiento / hallazgos</div>
            <div id="kpiSegCompliance" className="text-xl font-semibold text-gray-900 dark:text-gray-50 mono mt-0.5">—</div>
            <div id="kpiSegSub" className="text-xs text-gray-600 dark:text-gray-400">Equipos con ciclo &lt; 28d o hallazgo activo</div>
          </div>
                  </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">Tendencia semanal</h3>
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Últimas 10 semanas</span>{' '}
          </div>
          <div className="relative h-48 w-full"><canvas id="chartCiclosTrend"></canvas></div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">Pareto no realizados</h3>
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Top causas</span>{' '}
          </div>
          <div className="relative h-48 w-full"><canvas id="chartCiclosPareto"></canvas></div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">Envejecimiento del atraso (aging)</h3>
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Equipos vencidos</span>{' '}
          </div>
          <div className="relative h-48 w-full"><canvas id="chartCiclosAging"></canvas></div>
        </div>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3.5">
        <div className="mp-tabs flex items-center gap-2">
          <button id="tabConsolidadoBtn" onClick={() => w.switchTab('consolidado')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white transition flex items-center gap-2">
            <span>Consolidado por equipo (ciclos 28D / seguimiento)</span>{' '}
          </button>
          <button id="tabSeguimientosBtn" type="button" onClick={() => w.switchTab('seguimientos')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition flex items-center gap-2">
            <i className="fa-solid fa-crosshairs text-purple-700 dark:text-purple-400" aria-hidden="true"></i>
            <span>Ventana de Seguimientos</span>
            <span id="segTabBadge" className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[11px] font-bold text-purple-900 dark:bg-purple-950/70 dark:text-purple-200 mono">0</span>
          </button>
          <button id="tabHistorialBtn" onClick={() => w.switchTab('historial')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center gap-2">
            <span>Historial completo de semanas (<span id="histCountBadge">1380</span>)</span>{' '}
          </button>
          <button id="tabProyeccionBtn" onClick={() => w.switchTab('proyeccion')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center gap-2">
            <span>Proyección <span id="tabProyeccionLabel">PMS51</span></span>{' '}
          </button>
        </div>

        <div className="mp-acciones flex flex-wrap items-center gap-2">
          <button onClick={() => w.openNewMedicionModal()} data-roles="administrador,analista" className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5">
            <i className="fa-solid fa-plus" aria-hidden="true"></i>{' '}
            <span>Registrar medición manual</span>{' '}
          </button>
          <button onClick={() => w.openBatchCycleModal()} data-roles="administrador,analista" className="bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-900/50 text-gray-900 dark:text-gray-50 border border-gray-300 dark:border-gray-800 text-xs font-semibold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5">
            <span>Ajuste masivo de días</span>{' '}
          </button>
        </div>
      </div>

      
      <div className="mp-filtros grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 dark:text-gray-400 text-xs" aria-hidden="true"></i>{' '}
          <input type="text" id="searchInput" placeholder="Buscar equipo (ej. MH3471, MH2702), OM, actividad..." className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg pl-8 pr-3 py-2 text-xs text-gray-900 dark:text-gray-50 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950" />
        </div>

        <div>
          <select id="areaFilter" aria-label="Filtrar por área" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todas las áreas</option>
          </select>
        </div>

        <div>
          <select id="statusFilter" aria-label="Filtrar por estado" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todos los estados</option>
            <option value="CICLO_PENDIENTE">⏳ Ciclo actual: pendiente en ciclo</option>
            <option value="CICLO_MEDIDO">✓ Ciclo actual: medido en ciclo</option>
            <option value="CICLO_NO_MEDIDO">⊘ Ciclo actual: no medido (con motivo)</option>
            <option value="PROX_Y_VENC">⚠️ Próximos + Vencidos (≤ 7d)</option>
            <option value="PROXIMO">🟡 Próximos a vencer (0 a 7 días)</option>
            <option value="VENCIDO">🔴 Vencidos (&lt; 0 días)</option>
            <option value="SEGUIMIENTO">🟣 En Seguimiento (Ciclo ≠ 28D)</option>
            <option value="ALDIA">🟢 Al día (&gt; 7 días)</option>
            <option value="FUERA_DE_LINEA">⚪ Stand By / F/S (Plomo)</option>
            <option value="SIN_MEDICION">🔵 Sin ejecución registrada</option>
          </select>
        </div>

        <div>
          <select id="criticoFilter" aria-label="Filtrar por criticidad" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Criticidad: todos</option>
            <option value="CRITICO">🔥 Solo equipos críticos</option>
            <option value="NORMAL">Estándar</option>
          </select>
        </div>

        <div>
          <select id="sortFilter" aria-label="Ordenar" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="URGENCIA">Orden: más urgentes primero</option>
            <option value="RECIENTES">Orden: medidos más reciente</option>
            <option value="EQUIPO">Orden: código equipo (A-Z)</option>
            <option value="AREA">Orden: área planta</option>
          </select>
        </div>
      </div>
    </section>

    
    <section id="viewConsolidado" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-600 dark:text-gray-400">{' '}
          Mostrando <span id="visibleCount" className="font-semibold text-gray-900 dark:text-gray-50 mono">0</span> equipos consolidados ·
          {' '}<span className="text-gray-600 dark:text-gray-400">Edita directamente la columna <strong className="text-gray-900 dark:text-gray-50">Ciclo (días)</strong> para poner un equipo en seguimiento (ej. 7, 14, 15 días) o volver a 28D.</span>{' '}
          <span className="text-gray-600 dark:text-gray-400">La proyección PMS muestra la próxima medición según el ciclo.</span>{' '}
        </div>
        <div id="uploadBanner" className="hidden text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
          <i className="fa-solid fa-circle-check" aria-hidden="true"></i>{' '}
          <span id="uploadBannerText"></span>{' '}
        </div>
      </div>

      <div className="mp-table-wrap overflow-x-auto max-h-[640px]">
        <table className="mp-table mp-table--compact w-full text-left border-collapse">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-2.5 px-2">Estado ciclo</th>
              <th className="py-2.5 px-2">Área</th>
              <th className="py-2.5 px-2">Equipo</th>
              <th className="py-2.5 px-2">Últ. Actividad / SAP</th>
              <th className="py-2.5 px-2">Últ. Medición</th>
              <th className="py-2.5 px-2 text-center">Transc.</th>
              <th className="py-2.5 px-2 text-center">Ciclo (d)</th>
              <th className="py-2.5 px-2 text-center">Rest.</th>
              <th className="py-2.5 px-2">Próx. fecha</th>
              <th className="py-2.5 px-2" title="Semana calendario PMS proyectada de la próxima medición. Si está vencido, se proyecta a la siguiente ocurrencia del ciclo.">Proy. PMS</th>
              <th className="py-2.5 px-2">Nota / motivo</th>
              <th className="py-2.5 px-2 text-right sticky right-0 bg-white/95 shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)] dark:bg-gray-950" data-roles="administrador,analista">Acciones</th>
            </tr>
          </thead>
          <tbody id="consolidadoBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
          </tbody>
        </table>
      </div>
    </section>

    
    <section id="viewHistorial" className="hidden rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-600 dark:text-gray-400 font-semibold">Filtrar semana Excel:</span>{' '}
          <select id="semanaFilter" aria-label="Filtrar por semana del Excel" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="ALL">Todas las semanas</option>
          </select>
          <select id="realizadoFilter" aria-label="Filtrar por realizados o pendientes" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="ALL">Todos (realizados + pendientes)</option>
            <option value="TRUE">Solo realizados (✓)</option>
            <option value="FALSE">Solo no realizados (✕)</option>
          </select>
        </div>
        <div className="text-xs text-gray-600 dark:text-gray-400">{' '}
          Mostrando primeros <span id="histShownCount" className="text-gray-900 dark:text-gray-50 font-semibold mono">0</span> registros filtrados
        {' '}</div>
      </div>

      <div className="mp-table-wrap overflow-x-auto max-h-[640px]">
        <table className="mp-table mp-table--compact w-full text-left border-collapse">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-2.5 px-3">Sem.</th>
              <th className="py-2.5 px-3">Fecha Progr.</th>
              <th className="py-2.5 px-3">Área</th>
              <th className="py-2.5 px-3">Equipo</th>
              <th className="py-2.5 px-3">OM</th>
              <th className="py-2.5 px-3">Actividad</th>
              <th className="py-2.5 px-3 text-center">Estado</th>
              <th className="py-2.5 px-3">Fecha Ejecución</th>
              <th className="py-2.5 px-3">Motivo no realizado</th>
            </tr>
          </thead>
          <tbody id="historialBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
          </tbody>
        </table>
      </div>
    </section>

    
    <section id="viewProyeccion" className="hidden rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-gray-900 dark:text-gray-50">Programa proyectado:</span>{' '}
          <select id="proyeccionWeekSelect" aria-label="Semana del programa proyectado" className="bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-indigo-500"></select>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300">
            <span>Cupo máx.:</span>{' '}
            <input id="proyeccionMaxInput" type="number" min="1" max="500" defaultValue="40" className="w-16 bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 mono text-center focus:outline-hidden focus:border-indigo-500" />
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
            <input id="proyeccionIncludeOverdue" type="checkbox" defaultChecked className="rounded-sm border-gray-300 dark:border-gray-800 text-indigo-700 dark:text-indigo-400 focus:ring-indigo-500" />
            <span>Incluir arrastre vencido</span>{' '}
          </label>
          <span id="proyeccionSummary" className="text-xs text-gray-600 dark:text-gray-400 font-medium"></span>{' '}
        </div>
        <button type="button" onClick={() => w.exportProyeccionPmsCsv()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition inline-flex items-center gap-1.5">
          <i className="fa-solid fa-file-csv" aria-hidden="true"></i>{' '}
          <span>Exportar CSV proyección</span>{' '}
        </button>
      </div>

      
      <div id="proyeccionAreaChips" className="px-4 py-2.5 bg-white dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 flex flex-wrap gap-2"></div>

      <div className="mp-table-wrap overflow-x-auto max-h-[640px]">
        <table className="mp-table mp-table--compact w-full text-left border-collapse">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-2.5 px-2.5">Cupo semanal</th>
              <th className="py-2.5 px-2.5">Motivo inclusión</th>
              <th className="py-2.5 px-2.5">Área</th>
              <th className="py-2.5 px-2.5">Equipo</th>
              <th className="py-2.5 px-2.5">Últ. Medición</th>
              <th className="py-2.5 px-2.5 text-center">Ciclo (d)</th>
              <th className="py-2.5 px-2.5">Fecha proyectada</th>
              <th className="py-2.5 px-2.5">Proyección PMS</th>
              <th className="py-2.5 px-2.5">Nota / hallazgo</th>
            </tr>
          </thead>
          <tbody id="proyeccionBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs"></tbody>
        </table>
      </div>
    </section>

    <section id="viewSeguimientos" className="hidden space-y-4"></section>

  
    </>
  );
}

export function Modales() {
  return (
    <>
  

  
  <div id="editModal" className="fixed inset-0 z-50 hidden bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-lg w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
            <i className="fa-solid fa-sliders text-gray-600 dark:text-gray-400" aria-hidden="true"></i>{' '}
            <span>Configurar ciclo de seguimiento</span>{' '}
          </h3>
          <p id="editModalSubtitle" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('editModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50">
          <i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Días del ciclo de medición</label>
          <div className="flex flex-wrap gap-2 mb-2">
            <button type="button" onClick={() => w.setModalDays(7)} className="px-2.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 text-xs font-semibold">7D (Semanal)</button>
            <button type="button" onClick={() => w.setModalDays(14)} className="px-2.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 text-xs font-semibold">14D (Quincenal)</button>
            <button type="button" onClick={() => w.setModalDays(15)} className="px-2.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 text-xs font-semibold">15D (Seguimiento)</button>
            <button type="button" onClick={() => w.setModalDays(21)} className="px-2.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 text-xs font-semibold">21D</button>
            <button type="button" onClick={() => w.setModalDays(28)} className="px-2.5 py-1 rounded-sm bg-emerald-100 dark:bg-emerald-400/10 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30 text-xs font-semibold">28D (Estándar)</button>
          </div>
          <input type="number" id="editCycleDays" aria-label="Días de ciclo" min="1" max="365" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-purple-300" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Última fecha ejecución</label>
            <input type="date" id="editLastDate" aria-label="Última fecha de ejecución" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
          </div>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400">
              <input type="checkbox" id="editCritico" className="rounded-sm bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800 text-blue-700 dark:text-blue-400 focus:ring-blue-500" />
              <span>Equipo crítico 🔥</span>{' '}
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400">
              <input type="checkbox" id="editStandBy" className="rounded-sm bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 focus:ring-gray-300 dark:focus:ring-gray-800" />
              <span>Stand by / fuera de línea (plomo)</span>{' '}
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Motivo / nota técnica de seguimiento</label>
          <input type="text" id="editNote" placeholder="Ej: Alza en Dynamox, temperatura reductor >95°C, monitoreo semanal..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-purple-300" />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.closeModal('editModal')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">Cancelar</button>
        <button onClick={() => w.saveEquipmentConfig()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white">Guardar cambios</button>
      </div>
    </div>
  </div>

  
  <div id="newMedModal" className="fixed inset-0 z-50 hidden bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-lg w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-check-double text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
          <span>Registrar medición ejecutada</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('newMedModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Código equipo *</label>
          <input type="text" id="nmEquipo" list="equiposDatalist" placeholder="Ej: MH2702" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-sky-500" />
          <datalist id="equiposDatalist"></datalist>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Área Real</label>
          <select id="nmArea" aria-label="Área real" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 font-semibold focus:outline-hidden focus:border-sky-500">
            <option value="">Auto según activo…</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Fecha ejecución *</label>
          <input type="date" id="nmFecha" aria-label="Fecha de ejecución" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-sky-500" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Semana / OM</label>
          <input type="text" id="nmSemana" placeholder="Ej: 49" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-sky-500" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Resultado en ciclo *</label>
          <select id="nmEstadoResultado" aria-label="Resultado en ciclo" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-sky-500">
            <option value="MEDIDO">✓ Medido / cumplido</option>
            <option value="NO_MEDIDO">⊘ No medido (registrar motivo)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Motivo si no medido</label>
          <input type="text" id="nmMotivoNoMedido" placeholder="Ej: Equipo detenido / Sin acceso" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-sky-500" />
        </div>
        <div className="col-span-2">
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Actividad / observación</label>
          <input type="text" id="nmActividad" aria-label="Actividad u observación" defaultValue="MONCON VIB Y TERMOGRAFÍA (SEGUIMIENTO)" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-sky-500" />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.closeModal('newMedModal')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">Cancelar</button>
        <button onClick={() => w.saveNewMeasurement()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white" title="Queda en el historial. El ciclo lo cierra la OM programada en NOTI/CTEC de SAP.">Registrar en historial</button>
      </div>
    </div>
  </div>

  
  <div id="batchModal" className="fixed inset-0 z-50 hidden bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-md w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50">Ajuste masivo de días de ciclo</h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('batchModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400">Aplica un ciclo personalizado a varios equipos a la vez (separados por coma o espacio) o restablece todos a 28 días.</p>
      <div>
        <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Equipos (ej: MH2702, MH3321, MH3323, MH2706)</label>
        <textarea id="batchEquipos" rows={3} placeholder="MH2702, MH3321, MH3323..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-xs text-gray-900 dark:text-gray-50 mono uppercase focus:outline-hidden focus:border-purple-300"></textarea>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Nuevo ciclo (días)</label>
          <input type="number" id="batchDays" aria-label="Nuevo ciclo en días" defaultValue="14" min="1" max="365" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Nota seguimiento</label>
          <input type="text" id="batchNote" placeholder="Ej: Seguimiento vulnerabilidad" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50" />
        </div>
      </div>
      <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.resetAllCyclesTo30()} className="text-xs text-rose-700 dark:text-rose-400 hover:underline">Restaurar todos a 28D</button>
        <div className="flex gap-2">
          <button onClick={() => w.closeModal('batchModal')} className="px-3 py-1.5 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cancelar</button>
          <button onClick={() => w.applyBatchCycles()} className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white">Aplicar</button>
        </div>
      </div>
    </div>
  </div>

  
  <div id="waModal" className="fixed inset-0 z-50 hidden bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-2xl w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-brands fa-whatsapp text-emerald-700 dark:text-emerald-400 text-lg" aria-hidden="true"></i>{' '}
          <span>Resumen de ciclos próximos y seguimientos (WhatsApp)</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('waModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <textarea id="waText" aria-label="Texto del resumen para WhatsApp" rows={14} className="w-full bg-[#F4F6F8] dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-3.5 text-xs text-gray-700 dark:text-gray-300 mono leading-relaxed focus:outline-hidden"></textarea>
      <div className="flex justify-end gap-2">
        <button onClick={() => w.closeModal('waModal')} className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cerrar</button>
        <button onClick={() => w.copyWhatsappText()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-2">
          <i className="fa-regular fa-copy" aria-hidden="true"></i>{' '}
          <span>Copiar mensaje</span>{' '}
        </button>
      </div>
    </div>
  </div>

  
  <div id="eqDetailModal" className="fixed inset-0 z-50 hidden bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-3xl w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h3 id="eqDetailTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50">Historial del equipo</h3>
          <p id="eqDetailSub" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
          <div id="eqDetailTracker" className="mt-1.5"></div>
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('eqDetailModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <div className="overflow-y-auto max-h-96 tr-desplazable" tabIndex={0} role="region" aria-label="Historial del equipo">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-white dark:bg-gray-950 text-gray-600 dark:text-gray-400 uppercase text-xs">
            <tr>
              <th className="py-2 px-3">Sem.</th>
              <th className="py-2 px-3">Fecha Progr.</th>
              <th className="py-2 px-3">OM</th>
              <th className="py-2 px-3">Actividad</th>
              <th className="py-2 px-3">Estado</th>
              <th className="py-2 px-3">Fecha ejec.</th>
              <th className="py-2 px-3">Motivo</th>
            </tr>
          </thead>
          <tbody id="eqDetailBody" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
        </table>
      </div>
    </div>
  </div>

  
  
  
  

    </>
  );
}
