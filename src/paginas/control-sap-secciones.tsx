// ============================================================================
// control-sap.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */


export function Contenido() {
  return (
    <>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          
          <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-800 p-0.5" role="group" aria-label="Modo de período">
            <button type="button" data-period-mode="week" className="period-mode-btn px-2.5 py-1 rounded-md text-xs font-semibold transition bg-blue-600 text-white shadow-xs">
              <i className="fa-solid fa-calendar-week mr-1" aria-hidden="true"></i>Semana
            {' '}</button>
            <button type="button" data-period-mode="month" className="period-mode-btn px-2.5 py-1 rounded-md text-xs font-semibold transition text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-50">
              <i className="fa-regular fa-calendar mr-1" aria-hidden="true"></i>Mes
            {' '}</button>
            <button type="button" data-period-mode="range" className="period-mode-btn px-2.5 py-1 rounded-md text-xs font-semibold transition text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-50">
              <i className="fa-solid fa-calendar-days mr-1" aria-hidden="true"></i>Rango fechas
            {' '}</button>
          </div>

          
          <div id="periodWeekWrap" className="flex items-center gap-2">
            <label htmlFor="weekFilter" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 whitespace-nowrap">Semana:</label>
            <select id="weekFilter" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500">
              <option value="ALL">Todas las semanas</option>
            </select>
          </div>

          
          <div id="periodMonthWrap" className="hidden flex items-center gap-2">
            <label htmlFor="monthFilter" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 whitespace-nowrap">Mes:</label>
            <select id="monthFilter" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="ALL">Todos los Meses</option>
            </select>
          </div>

          
          <div id="periodRangeWrap" className="hidden flex flex-wrap items-center gap-2">
            <label htmlFor="dateFromFilter" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 whitespace-nowrap">Desde:</label>
            <input id="dateFromFilter" type="date" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
            <label htmlFor="dateToFilter" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 whitespace-nowrap">Hasta:</label>
            <input id="dateToFilter" type="date" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
          </div>

          
          <div className="flex items-center gap-2">
            <label htmlFor="areaFilter" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 whitespace-nowrap">
              <i className="fa-solid fa-industry text-sky-700 dark:text-sky-400 mr-1" aria-hidden="true"></i>Área:
            {' '}</label>
            <select id="areaFilter" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="ALL">Todas las áreas</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-1.5">
            <label htmlFor="metaKpiInput" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 whitespace-nowrap">
              <i className="fa-solid fa-bullseye text-emerald-700 dark:text-emerald-400 mr-1" aria-hidden="true"></i>Meta (%):
            {' '}</label>
            <input id="metaKpiInput" type="number" min="50" max="100" step="1" defaultValue="90" className="w-16 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-sm px-2 py-0.5 text-xs font-semibold text-gray-900 dark:text-gray-50 mono text-center focus:outline-hidden focus:border-blue-500" />
          </div>

          <button id="btnCerrarSemana" type="button" data-roles="administrador,analista" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white transition shadow-xs" title="Marcar los PMS pendientes (!= NOTI y != CTEC) del período activo como REPROG con motivo de desviación">
            <i className="fa-solid fa-calendar-check" aria-hidden="true"></i>{' '}
            <span>Cerrar semana / pasar pendientes a reprogramación</span>{' '}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-gray-200 dark:border-gray-800 text-xs">
        <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
          <i className="fa-solid fa-clock-rotate-left text-blue-700 dark:text-blue-400" aria-hidden="true"></i>{' '}
          <span>Período activo:</span>{' '}
          <strong id="activePeriodSummary" className="text-gray-900 dark:text-gray-50 mono">Todas las semanas</strong>{' '}
        </div>
        <div id="syncStatusBadge" className="text-xs text-gray-600 dark:text-gray-400 font-medium flex items-center gap-1.5">
          <i className="fa-solid fa-circle-notch fa-spin text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
          <span>Conectando con Firebase…</span>{' '}
        </div>
      </div>
    </section>

    
    <section className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3.5">
      <div id="kpiCardAdherencia" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-emerald-500 transition">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>% Adherencia programa</span>{' '}
          <i id="kpiAdherenciaIcon" className="fa-solid fa-bullseye text-emerald-700 dark:text-emerald-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiAdherencia" className="mp-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5 mono">—</div>
        <div id="kpiAdherenciaSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 / 0 PMS ejecutados · meta 90%</div>
      </div>

      <div id="kpiCardConsolidado" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-indigo-500 transition" title="Suma de Programadas Realizadas (OM 3*) + Emergentes Realizadas (OM 2*) comparado contra el Total Programado">
        <div className="flex items-center justify-between text-xs font-semibold text-indigo-700 dark:text-indigo-400">
          <span>Consolidado vs prog.</span>{' '}
          <i className="fa-solid fa-layer-group text-indigo-700 dark:text-indigo-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiConsolidado" className="mp-tabular text-2xl font-semibold text-indigo-700 dark:text-indigo-400 mt-1.5 mono">—</div>
        <div id="kpiConsolidadoSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 Prog. + 0 emerg. vs 0 prog.</div>
      </div>

      <div id="kpiCardAdjuntos" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-blue-400 transition border-l-4 border-l-blue-600">
        <div className="flex items-center justify-between text-blue-700 dark:text-blue-400 text-xs font-semibold">
          <span>Adjuntos técnicos</span>{' '}
          <i className="fa-solid fa-paperclip" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiAdjuntos" className="mp-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400 mt-1.5 mono">0%</div>
        <div id="kpiAdjuntosSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 con informe · 0 sin adjunto</div>
      </div>

      <div id="kpiCardCtec" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-sky-400 transition border-l-4 border-l-sky-500">
        <div className="flex items-center justify-between text-sky-700 dark:text-sky-400 text-xs font-semibold">
          <span>Cerrados (CTEC)</span>{' '}
          <i className="fa-solid fa-lock" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiCtec" className="mp-tabular text-2xl font-semibold text-sky-700 dark:text-sky-400 mt-1.5 mono">0</div>
        <div id="kpiCtecSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 NOTI pendientes de cierre CTEC</div>
      </div>

      <div id="kpiCardEmergentes" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-amber-400 transition border-l-4 border-l-amber-500">
        <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 text-xs font-semibold">
          <span>Órdenes emergentes</span>{' '}
          <i className="fa-solid fa-bolt" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiEmergentes" className="mp-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400 mt-1.5 mono">0</div>
        <div id="kpiEmergentesSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Atendidas fuera de programa semanal</div>
      </div>

      <div id="kpiCardRestantes" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-slate-400 transition border-l-4 border-l-slate-500">
        <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 text-xs font-semibold">
          <span>Órdenes restantes</span>{' '}
          <i className="fa-solid fa-hourglass-half" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiRestantes" className="mp-tabular text-2xl font-semibold text-slate-700 dark:text-slate-200 mt-1.5 mono">0</div>
        <div id="kpiRestantesSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">PMS pendientes por programa</div>
      </div>

      <div id="kpiCardReprog" role="button" tabIndex={0} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-rose-500/60 transition border-l-4 border-l-rose-500">
        <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 text-xs font-semibold">
          <span>Bandeja REPROG</span>{' '}
          <i className="fa-solid fa-calendar-xmark" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiReprog" className="mp-tabular text-2xl font-semibold text-rose-700 dark:text-rose-400 mt-1.5 mono">0</div>
        <div id="kpiReprogSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Sin órdenes reprogramadas</div>
      </div>
    </section>

    
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 lg:col-span-7 flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-3 mb-2 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-chart-line text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Tendencia semanal · % adherencia vs. meta
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Evolución semanal de cumplimiento PMS (NOTI + CTEC sobre programadas) según área seleccionada</p>
          </div>
          <span id="trendWeeksCount" className="text-xs font-semibold text-gray-600 dark:text-gray-400 mono">0 semanas</span>{' '}
        </div>
        <div className="chart-box flex-1">
          <canvas id="adherenceChart"></canvas>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 lg:col-span-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-3 mb-2 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-chart-bar text-amber-700 dark:text-amber-400 mr-1.5" aria-hidden="true"></i>Pareto de Causas de Desviación / Reprogramación
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Frecuencia y porcentaje acumulado de motivos en órdenes pendientes o reprogramadas del período</p>
          </div>
          <span id="deviationsCount" className="text-xs font-semibold text-gray-600 dark:text-gray-400 mono">0 casos</span>{' '}
        </div>
        <div className="chart-box flex-1">
          <canvas id="deviationsChart"></canvas>
        </div>
      </div>

      
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 lg:col-span-12 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-2 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-chart-column text-indigo-700 dark:text-indigo-400 mr-1.5" aria-hidden="true"></i>Consolidado de ejecución · realizado programa (OM 3*) + emergentes (OM 2*) vs. programado
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">La barra apilada muestra el trabajo total ejecutado (Programado + Emergente) comparado contra la línea del programa semanal</p>
          </div>
          <div className="flex items-center gap-1.5">
            <span id="consolidadoSummaryBadge" className="text-xs font-semibold text-gray-600 dark:text-gray-400 mono mr-1">—</span>{' '}
            <button id="btnConsolidadoPorSemana" type="button" className="mp-btn mp-btn--primary py-1 px-2.5 text-xs">Por Semana</button>
            <button id="btnConsolidadoPorArea" type="button" className="mp-btn py-1 px-2.5 text-xs">Por Área</button>
          </div>
        </div>
        <div className="chart-box flex-1">
          <canvas id="consolidadoChart"></canvas>
        </div>
      </div>
    </section>

    
    <section data-roles="administrador,analista" className="moncon-oculto-importar rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4">
      <div id="sapDropzone" className="dropzone-sap rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 px-4 py-3.5 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 cursor-pointer">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-lg bg-blue-50 dark:bg-blue-400/10 border border-blue-200 dark:border-blue-400/30 text-blue-700 dark:text-blue-400 flex items-center justify-center text-base">
            <i className="fa-solid fa-file-arrow-up" aria-hidden="true"></i>{' '}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-gray-50">Cargar reporte Excel SAP</h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-400/30">IW38 / IW39 · .xlsx / .csv</span>{' '}
              <span id="savedMappingBadge" className="hidden px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30">
                <i className="fa-solid fa-check mr-1" aria-hidden="true"></i>Mapeo automático guardado
              {' '}</span>{' '}
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{' '}
              Arrastra y suelta aquí tu exportación de SAP o haz clic para seleccionarla. Actualiza por <code className="mono">numeroOrden</code> conservando marcas de adjuntos, motivos y reprogramaciones previas.
            {' '}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button id="btnToggleRulesPanel" type="button" className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-gray-100 dark:hover:bg-gray-800 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-400/30 transition" title="Configurar reglas de auto-clasificación PMS vs Emergente">
            <i className="fa-solid fa-gears mr-1" aria-hidden="true"></i>Reglas de clasificación SAP
          {' '}</button>
          <button id="btnResetMapping" type="button" className="hidden px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition" title="Olvidar el mapeo guardado para re-confirmar columnas en la próxima carga">
            <i className="fa-solid fa-sliders mr-1" aria-hidden="true"></i>Cambiar mapeo
          {' '}</button>
          <button id="btnDownloadSampleXlsx" type="button" className="moncon-oculto-importar px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition" title="Descarga un archivo .xlsx con formato SAP IW38 de ejemplo para probar hoy mismo">
            <i className="fa-regular fa-file-excel text-emerald-700 dark:text-emerald-400 mr-1" aria-hidden="true"></i>Descargar Excel ejemplo SAP
          {' '}</button>
        </div>
      </div>

      
      <div id="classificationRulesPanel" className="hidden mt-3 pt-3.5 border-t border-gray-200 dark:border-gray-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-wand-magic-sparkles text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Reglas de clasificación automática SAP (PMS vs. emergente)
            {' '}</h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{' '}
              Se aplican automáticamente al importar reportes Excel SAP. Los cambios se guardan en este navegador (<code className="mono">localStorage</code>).
            {' '}</p>
          </div>
          <div className="flex items-center gap-2">
            <button id="btnResetRules" type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">
              <i className="fa-solid fa-rotate-left mr-1" aria-hidden="true"></i>Restablecer
            {' '}</button>
            <button id="btnSaveRules" type="button" className="px-3 py-1 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition">
              <i className="fa-solid fa-floppy-disk mr-1" aria-hidden="true"></i>Guardar reglas
            {' '}</button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div>
            <label htmlFor="rulePmsClasses" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Clases preventivas / predictivas (PMS)</label>
            <input id="rulePmsClasses" type="text" placeholder="PM01, PM02, MP01, MP02" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Separadas por coma. también clasifica PMS si tiene plan mant. / hoja de ruta.</p>
          </div>

          <div>
            <label htmlFor="ruleEmergClasses" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Clases de orden emergentes</label>
            <input id="ruleEmergClasses" type="text" placeholder="PM03, ZEM, EMG" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Códigos SAP que se marcan directo como Emergente.</p>
          </div>

          <div>
            <label htmlFor="ruleEmergPriorities" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Prioridades emergentes</label>
            <input id="ruleEmergPriorities" type="text" placeholder="1, EMERGENCIA, URGENTE" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Valores en columna prioridad que disparan emergente.</p>
          </div>

          <div>
            <label htmlFor="ruleEmergKeywords" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Palabras clave texto breve</label>
            <input id="ruleEmergKeywords" type="text" placeholder="EMG, EMERG, URGENTE, FALLA, DETENCION" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Si el texto breve contiene alguna, clasifica emergente.</p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
          <input id="ruleSameWeekBreak" type="checkbox" defaultChecked className="rounded-sm border-gray-300 dark:border-gray-800 text-blue-700 dark:text-blue-400 focus:ring-blue-500" />
          <span>Detectar quiebre de programa: marcar como <strong>EMERGENTE</strong> si NO tiene plan de mantenimiento y su fecha de creación cae en la misma semana operativa.</span>{' '}
        </label>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-gray-200 dark:border-gray-800 pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mr-1">
            <i className="fa-solid fa-filter text-blue-700 dark:text-blue-400 mr-1" aria-hidden="true"></i>Filtros rápidos:
          {' '}</span>{' '}

          <button id="pillRestantesBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-slate-400/10 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-400/30 hover:border-slate-400">
            <i className="fa-solid fa-hourglass-half" aria-hidden="true"></i>{' '}
            <span>Órdenes restantes (por programa)</span>{' '}
          </button>

          <button id="pillReprogBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-400/30 hover:border-rose-400">
            <i className="fa-solid fa-calendar-xmark" aria-hidden="true"></i>{' '}
            <span>Marcadas REPROG</span>{' '}
          </button>

          <button id="pillSinAdjuntoBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-400/30 hover:border-amber-400">
            <i className="fa-solid fa-file-circle-exclamation" aria-hidden="true"></i>{' '}
            <span>Notificados SIN adjunto (falta KPI)</span>{' '}
          </button>

          <button id="pillFaltaCtecBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-400/30 hover:border-sky-400">
            <i className="fa-solid fa-unlock-keyhole" aria-hidden="true"></i>{' '}
            <span>Falta cierre técnico (NOTI sin CTEC)</span>{' '}
          </button>

          <button id="pillEmergentesBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:border-amber-300">
            <i className="fa-solid fa-bolt text-amber-700 dark:text-amber-400" aria-hidden="true"></i>{' '}
            <span>Solo emergentes</span>{' '}
          </button>

          <button id="pillCicloPendSapBtn" type="button" className="quick-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-50 dark:bg-violet-400/10 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-400/30 hover:border-violet-400" title="Órdenes cuyo equipo/OM ya aparece medido en Ciclos pero aún no tiene cierre CTEC en SAP">
            <i className="fa-solid fa-arrows-rotate text-violet-700 dark:text-violet-400" aria-hidden="true"></i>{' '}
            <span>Medido en ciclos · falta SAP</span>{' '}
          </button>
        </div>

        <button id="clearFiltersBtn" type="button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">
          <i className="fa-solid fa-filter-circle-xmark" aria-hidden="true"></i>{' '}
          <span>Limpiar</span>{' '}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 dark:text-gray-400 text-xs" aria-hidden="true"></i>{' '}
          <input type="text" id="searchInput" placeholder="Buscar por N° Orden, Aviso, TAG (MH...), descripción o motivo..." className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg pl-8 pr-3 py-2 text-xs text-gray-900 dark:text-gray-50 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950" />
        </div>

        <div>
          <select id="tipoFilter" aria-label="Filtrar por tipo de orden" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Tipo orden: todos</option>
            <option value="PMS_PROGRAMADO">PMS Programado</option>
            <option value="EMERGENTE">Emergente</option>
            <option value="CORRECTIVO">Correctivo</option>
          </select>
        </div>

        <div>
          <select id="estadoFilter" aria-label="Filtrar por estado SAP" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Estado SAP: todos</option>
            <option value="PENDIENTE">Pendiente (LIB)</option>
            <option value="REPROG">Reprogramada (REPROG)</option>
            <option value="NOTI">Notificada (NOTI)</option>
            <option value="CTEC">Cierre técnico (CTEC)</option>
          </select>
        </div>

        <div>
          <select id="adjuntoFilter" aria-label="Filtrar por adjunto" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Adjunto: todos</option>
            <option value="CON">Con Adjunto OK</option>
            <option value="SIN">Sin Adjunto</option>
          </select>
        </div>
      </div>
    </section>

    
    <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-800 pb-2">
      <button id="tabBtnSapOrdenes" type="button" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white shadow-xs transition">
        <i className="fa-solid fa-table-list" aria-hidden="true"></i>{' '}
        <span>Órdenes SAP</span>{' '}
      </button>
      <button id="tabBtnCruceCiclosSap" type="button" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 transition">
        <i className="fa-solid fa-code-compare" aria-hidden="true"></i>{' '}
        <span>Cruce ciclos / SAP</span>{' '}
        <span id="cruceTabCountBadge" className="px-1.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 mono">—</span>{' '}
      </button>
    </div>

    
    <section id="panelSapOrdenes" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-600 dark:text-gray-400 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Mostrando <strong id="visibleCount" className="text-gray-900 dark:text-gray-50 mono">0</strong> de <strong id="periodCount" className="text-gray-900 dark:text-gray-50 mono">0</strong> órdenes en el periodo (<span id="totalGlobalCount" className="mono">0</span> histórico)</span>{' '}
        </div>
        <div className="text-xs text-gray-600 dark:text-gray-400 hidden md:block">{' '}
          Haz clic en el tipo para reclasificar <strong>PMS ↔ Emergente</strong>, o edita estado SAP, adjunto, motivo y REPROG directo en cada fila.
        {' '}</div>
      </div>

      <div tabIndex={0} role="region" aria-label="Órdenes SAP" className="tr-desplazable mp-table-wrap overflow-x-auto max-h-[660px]">
        <table className="mp-table mp-table--compact w-full text-left border-collapse">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-3 px-3">Semana</th>
              <th className="py-3 px-3">Orden / aviso</th>
              <th className="py-3 px-3">Área / Equipo</th>
              <th className="py-3 px-3">Descripción del Trabajo</th>
              <th className="py-3 px-3">Tipo</th>
              <th className="py-3 px-3 text-center">Estado SAP</th>
              <th className="py-3 px-3 text-center">Adjunto KPI</th>
              <th className="py-3 px-3">Motivo Desviación</th>
              <th className="py-3 px-3 text-center">Reprog.</th>
              <th className="py-3 px-3 text-right" data-roles="administrador,analista">Acciones</th>
            </tr>
          </thead>
          <tbody id="sapTableBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
            <tr>
              <td colSpan={10} className="py-12 text-center text-gray-600 dark:text-gray-400">
                <i className="fa-solid fa-circle-notch fa-spin mr-2 text-sky-700 dark:text-sky-400" aria-hidden="true"></i>Cargando órdenes SAP desde Firebase…
              {' '}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    
    <section id="panelCruceCiclosSap" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
            <i className="fa-solid fa-code-compare text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
            <span>Cruce ciclos (planilla interna) ↔ control SAP</span>{' '}
            <span id="cruceHeaderWeek" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-sky-100 dark:bg-sky-400/10 text-sky-800 dark:text-sky-300 mono">—</span>{' '}
          </h2>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{' '}
            Solo lectura. La regla de 28 días y las observaciones de no medición provienen exclusivamente de la planilla interna de Ciclos.
          {' '}</p>
        </div>
        <button id="btnExportCruceExcel" type="button" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs transition">
          <i className="fa-solid fa-file-excel" aria-hidden="true"></i>{' '}
          <span>Exportar cruce Excel</span>{' '}
        </button>
      </div>

      
      <div id="cruceSummaryCounts" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 p-3 border-b border-gray-200 dark:border-gray-800 bg-white/70 text-xs dark:bg-gray-950">
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2">
          <div className="text-xs font-semibold uppercase text-gray-600 dark:text-gray-400">Equipos semana</div>
          <div id="cruceCntTotal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mono mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-400/30 bg-emerald-50/70 dark:bg-emerald-400/10 p-2">
          <div className="text-xs font-semibold uppercase text-emerald-700 dark:text-emerald-400">OK (CTEC+Anexo)</div>
          <div id="cruceCntOk" className="text-lg font-semibold text-emerald-700 dark:text-emerald-400 mono mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50/70 dark:bg-amber-400/10 p-2">
          <div className="text-xs font-semibold uppercase text-amber-800 dark:text-amber-300">Falta NOTI</div>
          <div id="cruceCntFaltaNoti" className="text-lg font-semibold text-amber-800 dark:text-amber-300 mono mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-sky-200 dark:border-sky-400/30 bg-sky-50/70 dark:bg-sky-400/10 p-2">
          <div className="text-xs font-semibold uppercase text-sky-800 dark:text-sky-300">Falta CTEC/Anexo</div>
          <div id="cruceCntFaltaCtec" className="text-lg font-semibold text-sky-800 dark:text-sky-300 mono mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-rose-200 dark:border-rose-400/30 bg-rose-50/70 dark:bg-rose-400/10 p-2">
          <div className="text-xs font-semibold uppercase text-rose-700 dark:text-rose-400">Revisar respaldo</div>
          <div id="cruceCntRevisar" className="text-lg font-semibold text-rose-700 dark:text-rose-400 mono mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-gray-300 dark:border-gray-800 bg-gray-100 dark:bg-gray-800 p-2">
          <div className="text-xs font-semibold uppercase text-gray-700 dark:text-gray-300">No medido</div>
          <div id="cruceCntNoMedido" className="text-lg font-semibold text-gray-700 dark:text-gray-300 mono mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-orange-200 dark:border-orange-400/30 bg-orange-50/70 dark:bg-orange-400/10 p-2">
          <div className="text-xs font-semibold uppercase text-orange-800 dark:text-orange-300">Fuera 28 días</div>
          <div id="cruceCntFuera28" className="text-lg font-semibold text-orange-800 dark:text-orange-300 mono mt-0.5">—</div>
        </div>
      </div>

      
      <div className="p-3 border-b border-gray-200 dark:border-gray-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-gray-50 dark:bg-gray-900/50">
        <div className="relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 dark:text-gray-400 text-xs" aria-hidden="true"></i>{' '}
          <input type="text" id="cruceSearchInput" placeholder="Buscar MH, OM u observación..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>
        <div>
          <select id="cruceEstadoFilter" aria-label="Filtrar cruce por estado" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-1.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="ALL">Estado cruce: todos</option>
            <option value="REVISAR_RESPALDO">Revisar respaldo (NOTI sin medición)</option>
            <option value="FALTA_NOTI">Falta NOTI en SAP</option>
            <option value="FALTA_CTEC_ANEXO">Falta CTEC o adjunto</option>
            <option value="NO_MEDIDO">No medido en planilla</option>
            <option value="OK">OK · Medido y CTEC</option>
          </select>
        </div>
        <div>
          <select id="cruceAreaFilter" aria-label="Filtrar cruce por área" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-1.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="ALL">Área: todas</option>
          </select>
        </div>
      </div>

      <div tabIndex={0} role="region" aria-label="Cruce ciclos / SAP" className="tr-desplazable mp-table-wrap overflow-x-auto max-h-[620px]">
        <table className="mp-table mp-table--compact w-full text-left border-collapse">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-2.5 px-3">Equipo MH</th>
              <th className="py-2.5 px-3">Área</th>
              <th className="py-2.5 px-3">Estado cruce</th>
              <th className="py-2.5 px-3 text-center">Ciclo 28 d (planilla)</th>
              <th className="py-2.5 px-3 text-center">Últ. Medición</th>
              <th className="py-2.5 px-3">OMs (Ciclos / SAP)</th>
              <th className="py-2.5 px-3 text-center">SAP / Adjunto</th>
              <th className="py-2.5 px-3">Observación planilla / REPROG</th>
            </tr>
          </thead>
          <tbody id="cruceTableBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
            <tr>
              <td colSpan={8} className="py-10 text-center text-gray-600 dark:text-gray-400">
                <i className="fa-solid fa-circle-notch fa-spin mr-2 text-sky-700 dark:text-sky-400" aria-hidden="true"></i>Calculando cruce ciclos ↔ SAP…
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

  
  <div id="orderModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="orderModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Control Gestión SAP</p>
          <h2 id="orderModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Nueva Orden / PMS</h2>
        </div>
        <button type="button" data-close-modal="orderModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <form id="orderForm" className="mt-4 space-y-4" autoComplete="off">
        <input type="hidden" id="fOrderKey" />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="fNumeroOrden" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">N° Orden SAP *</label>
            <input id="fNumeroOrden" type="text" required placeholder="Ej. 31725905" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          </div>
          <div>
            <label htmlFor="fNumeroAviso" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">N° Aviso SAP</label>
            <input id="fNumeroAviso" type="text" placeholder="Ej. 11070657" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          </div>
          <div>
            <label htmlFor="fSemanaPlanificada" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Semana planificada *</label>
            <input id="fSemanaPlanificada" type="text" required placeholder="Ej. PMS49-2026" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          </div>
          <div>
            <label htmlFor="fFechaProgramada" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Fecha programada / ejec.</label>
            <input id="fFechaProgramada" type="date" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="fTagEquipo" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">TAG Equipo *</label>
            <input id="fTagEquipo" list="equiposDatalist" type="text" required placeholder="Ej. MH3471" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
            <datalist id="equiposDatalist"></datalist>
          </div>
          <div>
            <label htmlFor="fArea" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Área *</label>
            <select id="fArea" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="">Seleccionar área…</option>
            </select>
          </div>
          <div>
            <label htmlFor="fTipoOrden" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Tipo orden *</label>
            <select id="fTipoOrden" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="PMS_PROGRAMADO">PMS Programado</option>
              <option value="EMERGENTE">Emergente</option>
              <option value="CORRECTIVO">Correctivo</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="fDescripcionTrabajo" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Descripción del trabajo *</label>
          <input id="fDescripcionTrabajo" type="text" required placeholder="Ej. ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="fEstadoSAP" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Estado SAP *</label>
            <select id="fEstadoSAP" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="PENDIENTE">PENDIENTE (abierta / LIB)</option>
              <option value="NOTI">NOTI (notificada / ejecutada)</option>
              <option value="CTEC">CTEC (cierre técnico)</option>
            </select>
          </div>
          <div>
            <label htmlFor="fMotivoDesviacion" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Motivo de desviación</label>
            <select id="fMotivoDesviacion" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="">— Sin desviación —</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
            <input id="fTieneAdjunto" type="checkbox" className="rounded-sm border-gray-300 dark:border-gray-800 text-blue-700 dark:text-blue-400 focus:ring-blue-500" />
            <span>Informe técnico / evidencia adjunta (KPI Adjunto OK)</span>{' '}
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400 cursor-pointer">
            <input id="fReprogramado" type="checkbox" className="rounded-sm border-gray-300 dark:border-gray-800 text-rose-700 dark:text-rose-400 focus:ring-rose-500" />
            <span>Marcar en bandeja de reprogramación (REPROG)</span>{' '}
          </label>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" data-close-modal="orderModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg">
            <i className="fa-solid fa-floppy-disk mr-1.5" aria-hidden="true"></i>Guardar orden
          {' '}</button>
        </div>
      </form>
    </div>
  </div>

  
  <div id="mappingModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="mappingModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Importación directa SAP (IW38 / IW39)</p>
          <h2 id="mappingModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Confirmar mapeo de columnas SAP</h2>
          <p id="mappingFileInfo" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" data-close-modal="mappingModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="mt-4 space-y-4">
        <div className="rounded-lg bg-sky-50 dark:bg-sky-400/10 border border-sky-200 dark:border-sky-400/30 p-3 text-xs text-gray-700 dark:text-gray-300">
          <p className="font-semibold text-sky-800 dark:text-sky-300"><i className="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>Columnas auto-detectadas desde tu archivo SAP:</p>
          <p className="text-xs text-gray-700 dark:text-gray-300 mt-0.5">{' '}
            Confirma la asociación de columnas. Al guardar este mapeo, las próximas cargas con el mismo formato se importarán automáticamente.
            {' '}<strong>Upsert inteligente:</strong> actualiza el estado SAP (<code>PENDIENTE</code>/<code>NOTI</code>/<code>CTEC</code>) sin perder marcas manuales de adjuntos ni motivos de reprogramación.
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
                  <th className="py-2 px-2.5">Orden</th>
                  <th className="py-2 px-2.5">Semana</th>
                  <th className="py-2 px-2.5">TAG</th>
                  <th className="py-2 px-2.5">Área</th>
                  <th className="py-2 px-2.5">Tipo</th>
                  <th className="py-2 px-2.5">Estado SAP</th>
                  <th className="py-2 px-2.5">Descripción</th>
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

  
  <div id="closeWeekModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="closeWeekModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-700 dark:text-rose-400">Cierre de período · gestión PMS</p>
          <h2 id="closeWeekModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Cerrar semana / pasar pendientes a reprogramación</h2>
          <p id="closeWeekSubtitle" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" data-close-modal="closeWeekModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="mt-4 space-y-4">
        <div className="rounded-lg bg-rose-50 dark:bg-rose-400/10 border border-rose-200 dark:border-rose-400/30 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-rose-900 dark:text-rose-300">
            <p className="font-semibold"><i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>Órdenes PMS no ejecutadas (<code className="mono">!= NOTI</code> y <code className="mono">!= CTEC</code>):</p>
            <p className="text-xs text-rose-700 dark:text-rose-400 mt-0.5">Se marcarán como <strong>REPROG</strong> y registrarán su motivo de desviación para el cierre y los reportes PDF.</p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="closeWeekDefaultReason" className="text-xs font-semibold uppercase tracking-wider text-rose-800 dark:text-rose-300 whitespace-nowrap">Motivo por defecto:</label>
            <select id="closeWeekDefaultReason" className="bg-white dark:bg-gray-950 border border-rose-200 dark:border-rose-400/30 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-rose-500"></select>
            <button id="btnApplyDefaultReason" type="button" className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-rose-100 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-400/30 transition">Aplicar a todas</button>
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="Órdenes del cierre de semana" className="tr-desplazable overflow-x-auto max-h-72 border border-gray-200 dark:border-gray-800 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-400 uppercase sticky top-0">
              <tr>
                <th className="py-2 px-2.5 text-center w-10">
                  <input id="closeWeekSelectAll" aria-label="Seleccionar todas las órdenes pendientes" type="checkbox" defaultChecked className="rounded-sm border-gray-300 dark:border-gray-800 text-rose-700 dark:text-rose-400" />
                </th>
                <th className="py-2 px-2.5">Orden SAP</th>
                <th className="py-2 px-2.5">Semana</th>
                <th className="py-2 px-2.5">Equipo / Área</th>
                <th className="py-2 px-2.5">Descripción</th>
                <th className="py-2 px-2.5">Motivo de desviación</th>
              </tr>
            </thead>
            <tbody id="closeWeekTableBody" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
          </table>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <span id="closeWeekCounter" className="text-xs font-semibold text-gray-700 dark:text-gray-300">0 órdenes seleccionadas</span>{' '}
          <div className="flex items-center gap-2">
            <button type="button" data-close-modal="closeWeekModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
            <button id="btnConfirmCloseWeek" type="button" className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white transition shadow-lg shadow-rose-600/20">
              <i className="fa-solid fa-calendar-check mr-1.5" aria-hidden="true"></i>Confirmar cierre y marcar REPROG
            {' '}</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  
  <div id="whatsappModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="whatsappModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">Informe diario a jefatura</p>
          <h2 id="whatsappModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5"><i className="fa-brands fa-whatsapp text-emerald-700 dark:text-emerald-400 mr-1.5" aria-hidden="true"></i>Reporte WhatsApp · actividades cerradas del día</h2>
        </div>
        <button type="button" data-close-modal="whatsappModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
          <span>Fecha del reporte:</span>{' '}
          <input id="waDateInput" type="date" className="bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-emerald-500" />
        </label>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
          <span>Hallazgos:</span>{' '}
          <select id="waHallazgosScope" className="bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-emerald-500">
            <option value="DAY">Del día (creados o con seguimiento hoy)</option>
            <option value="WEEK">De la semana PMS</option>
            <option value="ACTIVE">Todos los activos</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
          <input id="waCompromisoChk" type="checkbox" />
          <span>Agregar compromiso para los pendientes</span>{' '}
        </label>
        <input id="waCompromisoTxt" type="text" aria-label="Texto del compromiso para los pendientes" maxLength={160} className="hidden w-64 bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-emerald-500" />
        <span id="waCountBadge" className="text-xs font-semibold text-gray-600 dark:text-gray-400"></span>{' '}
      </div>

      <textarea id="waPreviewText" aria-label="Texto del reporte para WhatsApp" rows={14} className="w-full bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-lg p-3 text-xs text-gray-900 dark:text-gray-50 mono leading-relaxed focus:outline-hidden focus:border-emerald-500"></textarea>

      <div className="pt-2 border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-end gap-2">
        <button type="button" data-close-modal="whatsappModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cerrar</button>
        <button id="btnCopyWhatsapp" type="button" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white border border-[var(--mp-accent-border)] shadow-xs transition inline-flex items-center gap-1.5">
          <i className="fa-regular fa-copy" aria-hidden="true"></i><span>Copiar texto</span>{' '}
        </button>
        <button id="btnOpenWhatsappWeb" type="button" className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition inline-flex items-center gap-1.5">
          <i className="fa-brands fa-whatsapp" aria-hidden="true"></i>Abrir WhatsApp
        {' '}</button>
      </div>
    </div>
  </div>

  
  

    </>
  );
}
