// ============================================================================
// hallazgos.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */
const w = window as any;

export function Contenido() {
  return (
    <>

    
    <section className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
      <div onClick={() => w.filterByQuick('ACTIVOS')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-blue-400 transition border-l-4 border-l-blue-600">
        <div className="flex items-center justify-between text-blue-700 dark:text-blue-400 text-xs font-semibold">
          <span>Condiciones activas</span>{' '}
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiActivos" className="mp-tabular text-2xl font-semibold text-gray-900 dark:text-gray-50 mt-1.5 mono">—</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Pendientes de solución</div>
      </div>

      <div onClick={() => w.filterByQuick('CRITICOS')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-rose-500/60 transition border-l-4 border-l-rose-500">
        <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 text-xs font-semibold">
          <span>Severidad alta / crítica</span>{' '}
          <i className="fa-solid fa-fire" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiCriticos" className="mp-tabular text-2xl font-semibold text-rose-700 dark:text-rose-400 mt-1.5 mono">—</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Prioridad de intervención</div>
      </div>

      <div onClick={() => w.filterByQuick('SEGUIMIENTO_HOY')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-purple-300/60 transition border-l-4 border-l-purple-500">
        <div className="flex items-center justify-between text-purple-700 dark:text-purple-400 text-xs font-semibold">
          <span>Seguimiento vencido / hoy</span>{' '}
          <i className="fa-solid fa-clock" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiSegVencido" className="mp-tabular text-2xl font-semibold text-purple-700 dark:text-purple-400 mt-1.5 mono">—</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Toca revisar en terreno</div>
      </div>

      <div onClick={() => w.switchMainTab('historico')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-emerald-500/60 transition border-l-4 border-l-emerald-500">
        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
          <span>Problemas resueltos</span>{' '}
          <i className="fa-solid fa-circle-check" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiResueltos" className="mp-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5 mono">—</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Cerrados y archivados</div>
      </div>

      <div onClick={() => w.switchMainTab('ranking')} className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 cursor-pointer hover:border-sky-500/60 transition border-l-4 border-l-sky-500">
        <div className="flex items-center justify-between text-sky-700 dark:text-sky-400 text-xs font-semibold">
          <span>Activos con historial</span>{' '}
          <i className="fa-solid fa-ranking-star" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiEquiposHist" className="mp-tabular text-2xl font-semibold text-sky-700 dark:text-sky-400 mt-1.5 mono">—</div>
        <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">Ver ranking de fallas</div>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button id="tabActivosBtn" onClick={() => w.switchMainTab('activos')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white transition flex items-center gap-2">
            <i className="fa-solid fa-clipboard-list" aria-hidden="true"></i>{' '}
            <span>Condiciones activas en Terreno (<span id="badgeActivosCount">0</span>)</span>{' '}
          </button>
          <button id="tabHistoricoBtn" onClick={() => w.switchMainTab('historico')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center gap-2">
            <i className="fa-solid fa-box-archive" aria-hidden="true"></i>{' '}
            <span>Histórico de resueltos (<span id="badgeResueltosCount">0</span>)</span>{' '}
          </button>
          <button id="tabRankingBtn" onClick={() => w.switchMainTab('ranking')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center gap-2">
            <i className="fa-solid fa-chart-bar" aria-hidden="true"></i>{' '}
            <span>Análisis por área y equipo (dónde falla más)</span>{' '}
          </button>
          <button id="tabSeguridadBtn" onClick={() => w.switchMainTab('seguridad')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition flex items-center gap-2">
            <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>{' '}
            <span>Seguridad · Condiciones inseguras (<span id="badgeSeguridadCount">0</span>)</span>{' '}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
          <span>Fecha referencia:</span>{' '}
          <input type="date" id="todayRefInput" aria-label="Fecha de referencia" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs text-gray-900 dark:text-gray-50 mono" />
        </div>
      </div>

      
      <div id="filtersBar" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 dark:text-gray-400 text-xs" aria-hidden="true"></i>{' '}
          <input type="text" id="searchInput" placeholder="Buscar equipo, componente, aviso, falla o seguimiento..." className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg pl-8 pr-3 py-2 text-xs text-gray-900 dark:text-gray-50 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950" />
        </div>

        <div>
          <select id="areaFilter" aria-label="Filtrar por área" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todas las áreas</option>
          </select>
        </div>

        <div>
          <select id="origenFilter" aria-label="Filtrar por origen" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todos los orígenes</option>
            <option value="TERRENO">Terreno / inspección</option>
            <option value="PLATAFORMA">Plataforma de análisis</option>
            <option value="SAP">Aviso SAP / OM</option>
            <option value="EXTERNO">Reporte externo</option>
          </select>
        </div>

        <div>
          <select id="sevFilter" aria-label="Filtrar por severidad" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todas las severidades</option>
            <option value="CRITICA">🔴 Crítica / Emergencia</option>
            <option value="ALTA">🟠 Alta (Alarma)</option>
            <option value="MEDIA">🟡 Media (Observación)</option>
          </select>
        </div>

        <div>
          <select id="techFilter" aria-label="Filtrar por técnica" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="ALL">Todas las técnicas</option>
            <option value="Vibraciones">Vibraciones</option>
            <option value="Termografía">Termografía</option>
            <option value="Ultrasonido / END">Ultrasonido / END</option>
            <option value="Inspección Visual / Mecánica">Inspección Visual / Mecánica</option>
            <option value="Lubricación / Fugas">Lubricación / Fugas</option>
          </select>
        </div>

        <div>
          <label htmlFor="sortFilter" className="sr-only">Ordenar hallazgos</label>
          <select defaultValue="prioridad" id="sortFilter" aria-label="Ordenar hallazgos" className="w-full bg-white/90 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500 dark:bg-gray-950">
            <option value="prioridad">Orden: Prioridad</option>
            <option value="recientes">Orden: Más recientes</option>
            <option value="antiguos">Orden: Más antiguos</option>
            <option value="equipo">Orden: Equipo</option>
            <option value="area">Orden: Área</option>
          </select>
        </div>
        <div role="group" aria-label="Agrupar hallazgos" className="lg:col-span-2 inline-flex items-center gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900">
          <span className="px-1.5 text-xs text-gray-600 dark:text-gray-400">Agrupar</span>
          <button type="button" data-agrupar="ninguno" aria-pressed="true" className="min-h-11 sm:min-h-8 flex-1 sm:flex-none rounded-md px-3 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50 aria-pressed:bg-white aria-pressed:text-gray-900 aria-pressed:shadow-xs aria-pressed:ring-1 aria-pressed:ring-gray-200 dark:aria-pressed:bg-gray-950 dark:aria-pressed:text-gray-50 dark:aria-pressed:ring-gray-800">Sin agrupar</button>
          <button type="button" data-agrupar="area" aria-pressed="false" className="min-h-11 sm:min-h-8 flex-1 sm:flex-none rounded-md px-3 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50 aria-pressed:bg-white aria-pressed:text-gray-900 aria-pressed:shadow-xs aria-pressed:ring-1 aria-pressed:ring-gray-200 dark:aria-pressed:bg-gray-950 dark:aria-pressed:text-gray-50 dark:aria-pressed:ring-gray-800">Área</button>
          <button type="button" data-agrupar="equipo" aria-pressed="false" className="min-h-11 sm:min-h-8 flex-1 sm:flex-none rounded-md px-3 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50 aria-pressed:bg-white aria-pressed:text-gray-900 aria-pressed:shadow-xs aria-pressed:ring-1 aria-pressed:ring-gray-200 dark:aria-pressed:bg-gray-950 dark:aria-pressed:text-gray-50 dark:aria-pressed:ring-gray-800">Equipo</button>
        </div>
      </div>
    </section>

    
    <section id="viewActivos" className="space-y-4">
      <div id="activosGrid" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3"></div>
    </section>

    
    <section id="viewHistorico" className="hidden rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-600 dark:text-gray-400">{' '}
          Registro histórico de hallazgos solucionados. Puedes reabrir un caso si la falla vuelve a presentarse o ver su foto original.
        {' '}</div>
        <button onClick={() => w.exportHistoryExcel()} data-roles="administrador,analista" className="bg-emerald-50 dark:bg-emerald-400/10 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30 text-xs font-semibold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5">
          <i className="fa-solid fa-file-excel" aria-hidden="true"></i>{' '}
          <span>Exportar análisis (5 hojas)</span>{' '}
        </button>
      </div>
      <div tabIndex={0} role="region" aria-label="Histórico de resueltos" className="tr-desplazable mp-table-wrap overflow-x-auto max-h-[620px]">
        <table className="mp-table mp-table--compact w-full text-left border-collapse text-xs">
          <thead className="bg-white/95 sticky top-0 z-10 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
            <tr>
              <th className="py-3 px-3.5">Foto</th>
              <th className="py-3 px-3">Área</th>
              <th className="py-3 px-3">Equipo</th>
              <th className="py-3 px-3">Componente</th>
              <th className="py-3 px-3">Técnica</th>
              <th className="py-3 px-3">Hallazgo / descripción</th>
              <th className="py-3 px-3">Detectado</th>
              <th className="py-3 px-3">Resuelto</th>
              <th className="py-3 px-3">Acción / solución aplicada</th>
              <th className="py-3 px-3 text-right" data-roles="administrador,analista">Opciones</th>
            </tr>
          </thead>
          <tbody id="historicoTableBody" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
        </table>
      </div>
    </section>

    
    <section id="viewRanking" className="hidden space-y-4">
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Resumen de fallas por área</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Totales, condiciones activas y equipo con mayor reincidencia en cada área.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-gray-600 dark:text-gray-400" htmlFor="analysisPeriod">Periodo:</label>
            <select id="analysisPeriod" ref={(el: any) => { if (el) el.onchange = function (this: any) { w.setAnalysisPeriod(this.value); }; }} className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-700 dark:text-gray-300 focus:outline-hidden focus:border-sky-500">
              <option value="ALL">Todo el histórico</option>
              <option value="12">Últimos 12 meses</option>
              <option value="6">Últimos 6 meses</option>
              <option value="3">Últimos 3 meses</option>
            </select>
            <button onClick={() => w.exportHistoryExcel()} data-roles="administrador,analista" className="bg-emerald-50 dark:bg-emerald-400/10 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30 text-xs font-semibold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5">
              <i className="fa-solid fa-file-excel" aria-hidden="true"></i>{' '}
              <span>Informe Excel (5 hojas)</span>{' '}
            </button>
          </div>
        </div>
        <div id="areaSummaryGrid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"></div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Tendencia mensual</h2>
              <p id="trendSubtitle" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Hallazgos detectados vs. resueltos en los últimos 6 meses.</p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold text-gray-600 dark:text-gray-400">
              <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-xs bg-sky-500"></span>Detectados</span>{' '}
              <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-xs bg-emerald-500"></span>Resueltos</span>{' '}
            </div>
          </div>
          <div id="trendChart" className="space-y-3"></div>
          <div id="trendSummary" className="mt-4 grid grid-cols-3 gap-2 text-center"></div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Fallas por técnica</h2>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Qué especialidad concentra más hallazgos y cuántos siguen activos.</p>
            </div>
          </div>
          <div id="techniqueSummary" className="space-y-3"></div>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Mapa de reincidencia y frecuencia de fallas por activo</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Consolida tanto condiciones activas como problemas ya resueltos para identificar qué equipos y componentes fallan más.</p>
          </div>
          <button onClick={() => w.openAnalysisWhatsappReport()} data-roles="administrador,analista" className="bg-emerald-50 dark:bg-emerald-400/10 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30 text-xs font-semibold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5">
            <i className="fa-brands fa-whatsapp" aria-hidden="true"></i>{' '}
            <span>Informe de reincidencia</span>{' '}
          </button>
        </div>
        <div className="mp-table-wrap overflow-x-auto">
          <table className="mp-table mp-table--compact w-full text-left border-collapse text-xs">
            <thead className="bg-white/95 text-xs uppercase tracking-wider text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800 dark:bg-gray-950">
              <tr>
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">Área</th>
                <th className="py-3 px-3">Equipo</th>
                <th className="py-3 px-3 text-center">Total hallazgos</th>
                <th className="py-3 px-3 text-center">Activos Hoy</th>
                <th className="py-3 px-3 text-center">Resueltos</th>
                <th className="py-3 px-3">Componentes más afectados</th>
                <th className="py-3 px-3">Técnicas recurrentes</th>
                <th className="py-3 px-3">Origen</th>
                <th className="py-3 px-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody id="rankingTableBody" className="divide-y divide-gray-200 dark:divide-gray-800"></tbody>
          </table>
        </div>
      </div>
    </section>

    <section id="viewSeguridad" className="hidden space-y-4">
      <div className="rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
        <div className="flex items-start gap-2.5">
          <i className="fa-solid fa-shield-halved text-rose-700 dark:text-rose-400 mt-0.5 shrink-0" aria-hidden="true"></i>
          <div>
            <p className="font-semibold">Bandeja exclusiva de Seguridad (Condiciones Inseguras)</p>
            <p className="mt-0.5 text-rose-800 dark:text-rose-300">Estos reportes viven separados en <code className="mono">moncon_seguridad_v1</code> y NO se mezclan con fallas operativas, KPIs de confiabilidad, ciclos ni RUL de equipos.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button id="btnNuevaSeguridad" type="button" data-roles="administrador,analista" data-write-action="1" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition flex items-center gap-1.5">
            <i className="fa-solid fa-plus" aria-hidden="true"></i>
            <span>Condición insegura</span>
          </button>
          <button id="btnSeguridadPdf" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-900 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-800 transition flex items-center gap-1.5">
            <i className="fa-regular fa-file-pdf text-rose-700 dark:text-rose-400" aria-hidden="true"></i>
            <span>PDF Seguridad</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 border-l-4 border-l-rose-500">
          <div className="text-xs font-semibold text-gray-600 dark:text-gray-400">Condiciones abiertas</div>
          <div id="segKpiAbiertos" className="mp-tabular text-2xl font-semibold text-gray-900 dark:text-gray-50 mt-1 mono">0</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 border-l-4 border-l-red-600">
          <div className="text-xs font-semibold text-rose-700 dark:text-rose-400">Riesgo ALTO abierto</div>
          <div id="segKpiAlto" className="mp-tabular text-2xl font-semibold text-rose-700 dark:text-rose-400 mt-1 mono">0</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 border-l-4 border-l-amber-500">
          <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">Riesgo MEDIO abierto</div>
          <div id="segKpiMedio" className="mp-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400 mt-1 mono">0</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 border-l-4 border-l-emerald-500">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Controladas / cerradas</div>
          <div id="segKpiCerrados" className="mp-tabular text-2xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1 mono">0</div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input type="text" id="segSearchInput" aria-label="Buscar condición insegura" placeholder="Buscar sector, tipo, descripción o equipo..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-rose-500" />
        <select id="segEstadoFilter" aria-label="Filtrar seguridad por estado" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-rose-500">
          <option value="ABIERTO">Solo abiertas</option>
          <option value="CERRADO">Controladas / cerradas</option>
          <option value="ALL">Todas</option>
        </select>
        <select id="segRiesgoFilter" aria-label="Filtrar seguridad por riesgo" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-rose-500">
          <option value="ALL">Todos los riesgos</option>
          <option value="ALTO">Riesgo ALTO</option>
          <option value="MEDIO">Riesgo MEDIO</option>
          <option value="BAJO">Riesgo BAJO</option>
        </select>
        <select id="segAreaFilter" aria-label="Filtrar seguridad por área" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-rose-500">
          <option value="ALL">Todas las áreas</option>
        </select>
      </div>

      <div id="seguridadList" className="space-y-3">
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-6 text-center text-xs text-gray-600 dark:text-gray-400">
          Cargando condiciones inseguras...
        </div>
      </div>
    </section>

  
    </>
  );
}

export function Modales() {
  return (
    <>
  

  
  
  <div id="gerenciaModal" className="fixed inset-0 z-50 hidden bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-3xl w-full p-6 space-y-4 shadow-2xl my-8">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-wand-magic-sparkles text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
          <span>Generar minuta ejecutiva para jefatura (desde pantallazo WhatsApp)</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('gerenciaModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>

      <p className="text-xs text-gray-600 dark:text-gray-400">Sube o arrastra un pantallazo de WhatsApp. La app leerá el texto mediante OCR, detectará los equipos y redactará un informe formal ordenado para enviar a la jefatura.</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        <div className="space-y-3">
          <div className="border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-lg p-4 text-center bg-gray-50 dark:bg-gray-900/50 hover:border-sky-500 transition">
            <label className="cursor-pointer block space-y-2">
              <i className="fa-solid fa-cloud-arrow-up text-sky-700 dark:text-sky-400 text-2xl" aria-hidden="true"></i>{' '}
              <span className="block text-xs font-semibold text-gray-900 dark:text-gray-50">Sube aquí el pantallazo de WhatsApp</span>{' '}
              <span className="text-xs text-gray-600 dark:text-gray-400">PNG, JPG, WEBP</span>{' '}
              <input type="file" id="ocrImageInput" accept="image/*" className="hidden" ref={(el: any) => { if (el) el.onchange = function (this: any, event: Event) { w.processWhatsappScreenshot(event); }; }} />
            </label>
          </div>
          <div id="ocrLoading" className="hidden text-center py-4 text-xs text-blue-700 dark:text-blue-400 font-semibold animate-pulse">
            <i className="fa-solid fa-spinner fa-spin mr-2" aria-hidden="true"></i>Leyendo texto del pantallazo (OCR)...
          {' '}</div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Texto extraído / editado del chat:</label>
            <textarea id="ocrTextResult" rows={7} placeholder="El texto detectado aparecerá aquí, o puedes escribir/pegar notas directas..." className="w-full bg-gray-50 border border-gray-200 dark:border-gray-800 rounded-lg p-3 text-xs text-gray-700 dark:text-gray-300 mono focus:outline-hidden focus:border-sky-500 dark:bg-gray-900"></textarea>
          </div>
          <button onClick={() => w.generateGerenciaReportFromText()} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs py-2.5 rounded-lg transition flex items-center justify-center gap-2">
            <i className="fa-solid fa-file-lines" aria-hidden="true"></i>{' '}
            <span>Generar reporte formal</span>{' '}
          </button>
        </div>

        
        <div className="bg-gray-50 border border-gray-200 dark:border-gray-800 rounded-lg p-4 flex flex-col justify-between space-y-3 dark:bg-gray-900">
          <div>
            <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2 mb-2">
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wider">Vista previa (minuta jefatura)</span>{' '}
              <span className="text-xs text-gray-600 dark:text-gray-400 mono">Mina Los Colorados</span>{' '}
            </div>
            <textarea id="gerenciaReportOutput" aria-label="Vista previa de la minuta para jefatura" rows={12} className="w-full bg-transparent border-0 text-xs text-gray-700 dark:text-gray-300 mono leading-relaxed focus:outline-hidden resize-none" readOnly></textarea>
          </div>
          <div className="flex gap-2">
            <button onClick={() => w.copyGerenciaReport()} className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs py-2 rounded-lg transition flex items-center justify-center gap-1.5">
              <i className="fa-regular fa-copy" aria-hidden="true"></i>{' '}
              <span>Copiar minuta</span>{' '}
            </button>
            <button onClick={() => w.downloadGerenciaTxt()} className="bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 font-semibold text-xs px-3 py-2 rounded-lg transition" title="Descargar como archivo de texto">
              <i className="fa-solid fa-download" aria-hidden="true"></i>{' '}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>

  
  <div id="findingModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-2xl w-full p-6 space-y-4 shadow-2xl my-8">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 id="findingModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-camera text-blue-700 dark:text-blue-400" aria-hidden="true"></i>{' '}
          <span>Registrar hallazgo de Terreno</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('findingModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        
        <div className="sm:col-span-3 bg-sky-50 dark:bg-sky-400/10 border border-sky-200 dark:border-sky-400/30 rounded-lg p-3.5 space-y-2">
          <label className="block text-xs font-semibold text-sky-700 dark:text-sky-400 flex items-center justify-between">
            <span><i className="fa-brands fa-whatsapp text-emerald-700 dark:text-emerald-400 mr-1.5 text-sm" aria-hidden="true"></i>Pegar mensaje o texto de WhatsApp de los muchachos:</span>{' '}
            <span className="text-xs text-gray-600 dark:text-gray-400">Autocompleta equipo, componente y severidad</span>{' '}
          </label>
          <div className="flex gap-2">
            <textarea id="waQuickParse" rows={2} placeholder="Ej: 27133 polea cola (jaula) descanso lado izquierdo con golpe fuerte, temperatura 60° eje 80°, envolvente > 9 gE..." className="w-full bg-gray-50 border border-gray-200 dark:border-gray-800 rounded-lg p-2 text-xs text-gray-700 dark:text-gray-300 mono focus:outline-hidden focus:border-sky-500 dark:bg-gray-900"></textarea>
            <button type="button" onClick={() => w.parseWhatsappMessage()} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-3.5 py-2 rounded-lg transition whitespace-nowrap self-end">
              <i className="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>Analizar
            {' '}</button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Código equipo *</label>
          <input type="text" id="fEquipo" list="eqList" ref={(el: any) => { if (el) el.oninput = function (this: any) { w.autoFillArea(this.value); }; }} placeholder="Ej: MH2702" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          <datalist id="eqList"></datalist>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Área *</label>
          <input type="text" id="fArea" placeholder="Ej: AR50" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Título / Componente *</label>
          <input type="text" id="fComponente" placeholder="Ej: Polea Cola P5, Reductor, Motor..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Técnica / especialidad</label>
          <select id="fTecnica" aria-label="Técnica o especialidad" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="Vibraciones">Vibraciones</option>
            <option value="Termografía">Termografía</option>
            <option value="Ultrasonido / END">Ultrasonido / END</option>
            <option value="Inspección Visual / Mecánica">Inspección Visual / Mecánica</option>
            <option value="Lubricación / Fugas">Lubricación / Fugas</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Origen del hallazgo *</label>
          <select id="fOrigen" aria-label="Origen del hallazgo" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="TERRENO">Terreno / inspección en planta</option>
            <option value="PLATAFORMA">Plataforma de análisis</option>
            <option value="SAP">Aviso SAP / OM</option>
            <option value="EXTERNO">Reporte externo</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Severidad</label>
          <select defaultValue="ALTA" id="fSeveridad" aria-label="Severidad" ref={(el: any) => { if (el) el.onchange = function (this: any) { w.applySeveritySuggestion(); }; }} className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="CRITICA">🔴 Crítica / Emergencia</option>
            <option value="ALTA">🟠 Alta (Alarma)</option>
            <option value="MEDIA">🟡 Media (Observación)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Aviso SAP (A1/A2) / OM</label>
          <input type="text" id="fAviso" placeholder="Ej: A1 15984133" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Fecha detección *</label>
          <input type="date" id="fFechaDeteccion" aria-label="Fecha de detección" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Frecuencia seguimiento (días)</label>
          <div className="flex flex-wrap gap-1.5">
            <input type="number" id="fFreqDias" aria-label="Frecuencia de seguimiento en días" defaultValue="7" min="1" max="180" ref={(el: any) => { if (el) el.onchange = function (this: any) { w.recalcNextFollowup(); }; }} className="w-16 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
            <button type="button" onClick={() => w.setFollowFreq(3)} className="px-1.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs text-gray-600 dark:text-gray-400">3D</button>
            <button type="button" onClick={() => w.setFollowFreq(7)} className="px-1.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs text-gray-600 dark:text-gray-400">7D</button>
            <button type="button" onClick={() => w.setFollowFreq(15)} className="px-1.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs text-gray-600 dark:text-gray-400">15D</button>
            <button type="button" onClick={() => w.setFollowFreq(30)} className="px-1.5 py-1 rounded-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs text-gray-600 dark:text-gray-400">30D</button>
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">{' '}
            Sugerido: crítica <span id="freqHintCritica">3</span>D · Alta <span id="freqHintAlta">7</span>D · Media <span id="freqHintMedia">15</span>D.
            {' '}<button type="button" onClick={() => w.openFreqConfigModal()} className="text-sky-700 dark:text-sky-400 font-semibold hover:underline">Configurar</button>
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Próximo seguimiento *</label>
          <input type="date" id="fProximoSeg" aria-label="Próximo seguimiento" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-amber-700 dark:text-amber-400 font-semibold mono focus:outline-hidden focus:border-blue-500" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Modo de falla (ISO 14224)</label>
          <select id="fModoFalla" aria-label="Modo de falla ISO 14224" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="">Sin clasificar</option>
            <option value="Rodamiento / Descanso">Rodamiento / Descanso</option>
            <option value="Desalineación">Desalineación</option>
            <option value="Desbalanceo">Desbalanceo</option>
            <option value="Soltura mecánica">Soltura mecánica</option>
            <option value="Lubricación / Contaminación">Lubricación / Contaminación</option>
            <option value="Sobrecalentamiento eléctrico">Sobrecalentamiento eléctrico</option>
            <option value="Engranaje / Transmisión">Engranaje / Transmisión</option>
            <option value="Cavitación / Flujo">Cavitación / Flujo</option>
            <option value="Desgaste estructural / Correas">Desgaste estructural / Correas</option>
            <option value="Instrumentación / Sensor">Instrumentación / Sensor</option>
            <option value="Otro">Otro</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Criticidad de proceso</label>
          <select defaultValue="B" id="fCriticidadProceso" aria-label="Criticidad de proceso" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="A">A · Crítico planta (sin respaldo)</option>
            <option value="B">B · Importante</option>
            <option value="C">C · Con respaldo</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Ventana de parada</label>
          <input type="text" id="fVentanaParada" placeholder="Ej: Parada Próxima / Mantención Mayor" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Condición operacional</label>
          <select id="fCondicionOp" aria-label="Condición operacional" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="PLENA_CARGA">Plena carga</option>
            <option value="CARGA_PARCIAL">Carga parcial</option>
            <option value="VACIO">En vacío</option>
            <option value="STAND_BY">Stand By / Detenido</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Lectura inicial As-Found (antes de intervenir)</label>
          <input type="text" id="fValorAntes" placeholder="Ej: 11.2 mm/s RMS · 88 °C · ISO 22/19/16" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
        </div>

        <label className="sm:col-span-3 flex items-start gap-2.5 bg-sky-50 dark:bg-sky-400/10 border border-sky-200 dark:border-sky-400/30 rounded-lg p-3 cursor-pointer">
          <input type="checkbox" id="fSyncCiclos" defaultChecked className="mt-0.5 rounded-sm bg-white dark:bg-gray-950 border-gray-300 dark:border-gray-800 text-blue-700 dark:text-blue-400 focus:ring-blue-500" />
          <span className="text-xs text-sky-800 dark:text-sky-300 leading-relaxed">
            <strong className="font-semibold">Crear / actualizar seguimiento automático en control de ciclos.</strong>{' '}
            Mientras el hallazgo esté activo, el equipo aparecerá en seguimiento con esta frecuencia y una nota con la última observación. Al resolverlo, el ciclo vuelve a 30D si no quedan otros hallazgos activos.
          {' '}</span>{' '}
        </label>

        <div className="sm:col-span-3">
          <label htmlFor="fDescripcion" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Análisis del hallazgo *</label>
          <textarea id="fDescripcion" rows={3} placeholder="Ej: Alza de temperatura en descanso lado motriz (98.5 °C vs 82.3 °C lado libre) o vibración global 6.8 mm/s RMS..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500"></textarea>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="fAccion" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Recomendación / acción técnica</label>
          <textarea id="fAccion" rows={2} placeholder="Ej: Generar aviso A1, revisar nivel de aceite en parada y verificar alineamiento del conjunto..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500"></textarea>
        </div>

        
        <div className="sm:col-span-3 bg-gray-50 dark:bg-gray-900/50 border border-dashed border-gray-200 dark:border-gray-800 rounded-lg p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="block text-xs font-semibold text-gray-700 dark:text-gray-300"><i className="fa-solid fa-photo-film text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Fotos y videos de evidencia (Terreno / termograma / espectro)</span>{' '}
              <span id="fMediaCountLabel" className="text-xs text-gray-600 dark:text-gray-400">0 / 6 archivos · Fotos comprimidas automáticamente (máx. 960 px) · Videos máx. 15 MB / 45 s.</span>{' '}
            </div>
            <label className="cursor-pointer bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-900 dark:text-gray-50 text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-800 inline-flex items-center gap-1.5">
              <i className="fa-solid fa-upload text-xs" aria-hidden="true"></i>{' '}
              <span>Agregar fotos / videos</span>{' '}
              <input type="file" id="fPhotoInput" accept="image/*,video/*" multiple className="hidden" ref={(el: any) => { if (el) el.onchange = function (this: any, event: Event) { w.handlePhotoSelected(event); }; }} />
            </label>
          </div>
          <div id="fPhotoPreviewBox" className="hidden mt-3 space-y-2">
            <img id="fPhotoPreviewImg" src="" alt="Vista previa" className="hidden" />
            <div id="fMediaPreviewList" className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2"></div>
            <div className="flex justify-end">
              <button type="button" onClick={() => w.clearCurrentPhoto()} className="text-xs text-rose-700 dark:text-rose-400 hover:underline">Quitar todos los archivos</button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.closeModal('findingModal')} className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">Cancelar</button>
        <button onClick={() => w.saveFinding()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white">Guardar hallazgo</button>
      </div>
    </div>
  </div>

  
  <div id="findingDetailModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-2xl w-full p-6 space-y-4 shadow-2xl my-8">
      <div className="flex items-start justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h3 id="findingDetailTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50"></h3>
          <p id="findingDetailSub" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('findingDetailModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>
      <div id="findingDetailBody" className="space-y-4 max-h-[72vh] overflow-y-auto pr-1"></div>
    </div>
  </div>

  
  <div id="resolveModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-md w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-circle-check text-emerald-700 dark:text-emerald-400" aria-hidden="true"></i>{' '}
          <span>Cerrar hallazgo (problema resuelto)</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('resolveModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <p id="resolveSubtitle" className="text-xs text-gray-600 dark:text-gray-400"></p>
      <div>
        <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Fecha de solución *</label>
        <input type="date" id="rFechaSolucion" aria-label="Fecha de solución" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Trabajo realizado / cierre técnico *</label>
        <textarea id="rNotaCierre" rows={3} placeholder="Ej: Cambio de rodamiento polea P5 en parada programada, valores normales (1.8 mm/s RMS)." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-emerald-500"></textarea>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 p-3">
        <div className="sm:col-span-2 text-xs font-semibold text-gray-700 dark:text-gray-300">Verificación post-intervención (As-Found → As-Left) &amp; ROI</div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">As-Found (antes)</label>
          <input type="text" id="rValorAntes" placeholder="Ej: 11.2 mm/s RMS" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">As-Left (después)</label>
          <input type="text" id="rValorDespues" placeholder="Ej: 1.8 mm/s · Zona A" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Resultado diagnóstico</label>
          <select id="rResultadoDiag" aria-label="Resultado del diagnóstico" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50">
            <option value="confirmada">Falla confirmada en terreno</option>
            <option value="otro_modo_falla">Otro modo de falla encontrado</option>
            <option value="falsa_alarma">Falsa alarma / sin daño</option>
          </select>
        </div>
        <div>
          <label htmlFor="rHorasEvitadas" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Horas detención evitada</label>
          <input type="number" id="rHorasEvitadas" min="0" max="500" step="1" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono" />
        </div>
        <label className="sm:col-span-2 flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
          <input type="checkbox" id="rFallaEvitada" defaultChecked className="rounded-sm border-gray-300 dark:border-gray-800 text-emerald-700 dark:text-emerald-400" />
          <span>Contabilizar como <strong>falla evitada</strong> en el módulo Confiabilidad y ROI</span>{' '}
        </label>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.closeModal('resolveModal')} className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cancelar</button>
        <button onClick={() => w.confirmResolveFinding()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white">Confirmar problema resuelto</button>
      </div>
    </div>
  </div>

  
  <div id="areaDetailModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-4xl w-full p-6 space-y-4 shadow-2xl my-8">
      <div className="flex items-start justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h3 id="areaDetailTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50"></h3>
          <p id="areaDetailSub" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('areaDetailModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>
      <div id="areaDetailBody" className="space-y-4 max-h-[72vh] overflow-y-auto pr-1"></div>
    </div>
  </div>

  
  <div id="freqConfigModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-md w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-sliders text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
          <span>Frecuencias sugeridas</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('freqConfigModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">{' '}
        Define cada cuántos días se propone el seguimiento según la severidad. Se aplica al crear un hallazgo y a las importaciones que no traigan frecuencia. Se guarda en este navegador.
      {' '}</p>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-rose-700 dark:text-rose-400 mb-1">🔴 Crítica</label>
          <input type="number" id="cfgFreqCritica" aria-label="Frecuencia para severidad crítica, en días" min="1" max="365" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-rose-400" />
          <span className="text-xs text-gray-600 dark:text-gray-400">días</span>{' '}
        </div>
        <div>
          <label className="block text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">🟠 Alta</label>
          <input type="number" id="cfgFreqAlta" aria-label="Frecuencia para severidad alta, en días" min="1" max="365" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-amber-400" />
          <span className="text-xs text-gray-600 dark:text-gray-400">días</span>{' '}
        </div>
        <div>
          <label className="block text-xs font-semibold text-sky-700 dark:text-sky-400 mb-1">🟡 Media</label>
          <input type="number" id="cfgFreqMedia" aria-label="Frecuencia para severidad media, en días" min="1" max="365" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-sky-400" />
          <span className="text-xs text-gray-600 dark:text-gray-400">días</span>{' '}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.resetFreqConfig(false)} className="px-3 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">{' '}
          Restaurar 3 / 7 / 15
        {' '}</button>
        <div className="flex gap-2">
          <button onClick={() => w.closeModal('freqConfigModal')} className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cancelar</button>
          <button onClick={() => w.saveFreqConfigFromModal()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white">Guardar</button>
        </div>
      </div>
    </div>
  </div>

  
  <div id="pdfSelModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="pdfSelTitulo">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-2xl w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 id="pdfSelTitulo" className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-regular fa-file-pdf text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
          <span>PDF de hallazgos</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('pdfSelModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">Elige el formato, el período (por fecha de detección), el estado y la severidad. Después marca o desmarca los hallazgos que quieres en el informe.</p>
      <fieldset className="space-y-2">
        <legend className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Formato del PDF</legend>
        <div className="flex flex-wrap gap-3 text-xs text-gray-700 dark:text-gray-300">
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelFormato" defaultValue="boletin" defaultChecked /> Boletín Ejecutivo Tremor (A4 · resumen + fichas con foto)</label>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelFormato" defaultValue="visual" /> Presentación Tremor (16:9 · láminas 2×2 con foto)</label>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelFormato" defaultValue="corporativo" /> Informe tabular (A4 · tablas de gestión)</label>
        </div>
        <div id="pdfSelRespBox" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="pdfSelResponsable" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Responsable / Analista (portada y pie)</label>
            <input type="text" id="pdfSelResponsable" placeholder="Ej: Equipo Monitoreo de Condiciones · MLC" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div>
            <label htmlFor="pdfSelAgrupar" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Orden / agrupación</label>
            <select id="pdfSelAgrupar" defaultValue="severidad" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50">
              <option value="severidad">Por severidad (urgentes primero)</option>
              <option value="area">Por área operativa</option>
              <option value="fecha">Por fecha de detección</option>
            </select>
          </div>
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Período</legend>
        <div className="flex flex-wrap gap-3 text-xs text-gray-700 dark:text-gray-300">
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelPeriodo" defaultValue="todos" defaultChecked /> Todos</label>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelPeriodo" defaultValue="dia" /> Un día</label>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelPeriodo" defaultValue="semana" /> Una semana</label>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="pdfSelPeriodo" defaultValue="rango" /> Entre fechas</label>
        </div>
        <div id="pdfSelFechaBox" className="hidden">
          <label htmlFor="pdfSelFecha" id="pdfSelFechaLabel" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Día</label>
          <input type="date" id="pdfSelFecha" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono" />
          <span id="pdfSelSemanaTxt" className="ml-2 text-xs text-gray-600 dark:text-gray-400"></span>{' '}
        </div>
        <div id="pdfSelRangoBox" className="hidden flex flex-wrap gap-3">
          <div>
            <label htmlFor="pdfSelDesde" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Desde</label>
            <input type="date" id="pdfSelDesde" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono" />
          </div>
          <div>
            <label htmlFor="pdfSelHasta" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Hasta</label>
            <input type="date" id="pdfSelHasta" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50 mono" />
          </div>
        </div>
      </fieldset>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="pdfSelEstado" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Estado</label>
          <select id="pdfSelEstado" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-gray-50">
            <option value="todos">Activos y resueltos</option>
            <option value="activos">Solo activos</option>
            <option value="resueltos">Solo resueltos</option>
          </select>
        </div>
        <fieldset>
          <legend className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Severidad</legend>
          <div className="flex flex-wrap gap-3 text-xs text-gray-700 dark:text-gray-300 pt-1">
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" name="pdfSelSev" defaultValue="CRITICA" defaultChecked /> Crítica</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" name="pdfSelSev" defaultValue="ALTA" defaultChecked /> Alta</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" name="pdfSelSev" defaultValue="MEDIA" defaultChecked /> Media</label>
          </div>
        </fieldset>
      </div>
      <div className="border border-gray-200 dark:border-gray-800 rounded-lg">
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800 text-xs">
          <span id="pdfSelConteo" className="font-semibold text-gray-700 dark:text-gray-300" aria-live="polite">0 hallazgos</span>{' '}
          <span className="flex gap-2">
            <button type="button" id="pdfSelTodos" className="px-2 py-1 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">Marcar todos</button>
            <button type="button" id="pdfSelNinguno" className="px-2 py-1 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">Ninguno</button>
          </span>{' '}
        </div>
        <ul id="pdfSelLista" className="max-h-64 overflow-y-auto divide-y divide-gray-200 dark:divide-gray-800 text-xs" aria-label="Hallazgos que entran al PDF"></ul>
      </div>
      <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
        <input type="checkbox" id="pdfSelFotos" defaultChecked /> Incluir fotos de evidencia
        {' '}<span id="pdfSelFotosTxt" className="text-xs text-gray-600 dark:text-gray-400"></span>{' '}
      </label>
      <div className="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button type="button" onClick={() => w.closeModal('pdfSelModal')} className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cancelar</button>
        <button type="button" id="pdfSelGenerar" className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50">Generar PDF</button>
      </div>
    </div>
  </div>

  
  <div id="followupModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-notes-medical text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
          <span>Registrar seguimiento</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('followupModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <p id="followupSubtitle" className="text-xs text-gray-600 dark:text-gray-400"></p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Fecha de control *</label>
          <input type="date" id="fuFecha" aria-label="Fecha de control" ref={(el: any) => { if (el) el.onchange = function (this: any) { w.recalcFollowupNext(); }; }} className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-sky-500" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Próximo seguimiento</label>
          <input type="date" id="fuProxima" aria-label="Próximo seguimiento" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-amber-700 dark:text-amber-400 font-semibold mono focus:outline-hidden focus:border-sky-500" />
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Observación / parámetro observado *</label>
        <textarea id="fuNota" rows={3} placeholder="Ej: Se controla temperatura, se mantiene en 96 °C sin aumento. Se solicita inspección de lubricación..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-sky-500"></textarea>
        <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">Quedará guardado en la memoria del hallazgo y se reflejará en la nota de Control de Ciclos.</p>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-800">
        <button onClick={() => w.closeModal('followupModal')} className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cancelar</button>
        <button onClick={() => w.saveFollowup()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white">Guardar seguimiento</button>
      </div>
    </div>
  </div>

  
  <div id="photoViewerModal" className="fixed inset-0 z-50 hidden bg-black/85 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => w.closeModal('photoViewerModal')}>
    <div className="max-w-4xl w-full bg-gray-50 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-3 dark:bg-gray-900" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between">
        <h4 id="pvTitle" className="text-sm font-semibold text-gray-900 dark:text-gray-50"></h4>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('photoViewerModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>
      <img id="pvImg" src="" alt="Evidencia" className="max-h-[75vh] w-auto mx-auto rounded-lg border border-gray-200 dark:border-gray-800" />
      <p id="pvDesc" className="text-xs text-gray-600 dark:text-gray-400"></p>
    </div>
  </div>

  
  <div id="eqHistModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-3xl w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h3 id="eqHistTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50"></h3>
          <p id="eqHistSub" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"></p>
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('eqHistModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button>
      </div>
      <div id="eqHistList" className="space-y-3 max-h-[65vh] overflow-y-auto pr-1"></div>
    </div>
  </div>

  
  <div id="waModal" className="fixed inset-0 z-50 hidden bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] dark:border-gray-800 max-w-2xl w-full p-6 space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-brands fa-whatsapp text-emerald-700 dark:text-emerald-400 text-lg" aria-hidden="true"></i>{' '}
          <span id="waModalTitle">Reporte de Hallazgos Activos para WhatsApp</span>{' '}
        </h3>
        <button type="button" aria-label="Cerrar" onClick={() => w.closeModal('waModal')} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-50"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
      <textarea id="waText" aria-label="Texto del reporte para WhatsApp" rows={14} className="w-full bg-gray-50 border border-gray-200 dark:border-gray-800 rounded-lg p-3.5 text-xs text-gray-700 dark:text-gray-300 mono leading-relaxed focus:outline-hidden dark:bg-gray-900"></textarea>
      <div className="flex justify-end gap-2">
        <button onClick={() => w.closeModal('waModal')} className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">Cerrar</button>
        <button onClick={() => w.copyWaText()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-2">
          <i className="fa-regular fa-copy" aria-hidden="true"></i>{' '}
          <span>Copiar mensaje</span>{' '}
        </button>
      </div>
    </div>
  </div>

  <div id="segModal" className="fixed inset-0 z-50 hidden bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="segModalTitle">
    <div className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl w-full max-w-lg shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
        <h3 id="segModalTitle" className="text-sm font-bold text-gray-900 dark:text-gray-50 flex items-center gap-2">
          <i className="fa-solid fa-shield-halved text-rose-700 dark:text-rose-400" aria-hidden="true"></i>
          <span>Registrar condición insegura</span>
        </h3>
        <button id="segCloseBtn" type="button" aria-label="Cerrar" className="w-8 h-8 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>
      <form id="segForm" className="p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="segRiesgo" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Nivel de riesgo</label>
            <select id="segRiesgo" className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-50">
              <option value="ALTO">ALTO</option>
              <option value="MEDIO" defaultValue="MEDIO">MEDIO</option>
              <option value="BAJO">BAJO</option>
            </select>
          </div>
          <div>
            <label htmlFor="segTipo" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Tipo de condición</label>
            <input id="segTipo" type="text" placeholder="Ej: Falta de resguardo, derrame..." className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-50" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="segArea" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Área operativa</label>
            <select id="segArea" required className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-50"></select>
          </div>
          <div>
            <label htmlFor="segEquipo" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Equipo MH cercano (opcional)</label>
            <input id="segEquipo" type="text" placeholder="Ej: MH5101" className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs uppercase text-gray-900 dark:text-gray-50" />
          </div>
        </div>
        <div>
          <label htmlFor="segLugar" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Sector / lugar exacto</label>
          <input id="segLugar" type="text" required placeholder="Ej: Pasillo nivel +2 lado oeste..." className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-50" />
        </div>
        <div>
          <label htmlFor="segDescripcion" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Descripción de la condición insegura</label>
          <textarea id="segDescripcion" rows={3} required placeholder="Describe el riesgo observado..." className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-50"></textarea>
        </div>
        <div>
          <label htmlFor="segAccion" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Acción inmediata tomada</label>
          <input id="segAccion" type="text" placeholder="Ej: Área segregada y avisado a supervisor..." className="w-full rounded-lg bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-800 px-3 py-2 text-xs text-gray-900 dark:text-gray-50" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button id="segCancelBtn" type="button" className="px-4 py-2 rounded-lg text-xs bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">Cancelar</button>
          <button id="segSubmitBtn" type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white">Guardar en Seguridad</button>
        </div>
      </form>
    </div>
  </div>

  <div id="segPhotoModal" className="fixed inset-0 z-50 hidden bg-black/85 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Foto de condición insegura">
    <div className="bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-gray-200 dark:border-gray-800">
        <p id="segPhotoCaption" className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">Evidencia de seguridad</p>
        <button id="segPhotoCloseBtn" type="button" aria-label="Cerrar foto" className="w-8 h-8 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>
      <div className="p-3 bg-gray-50 dark:bg-gray-900 flex items-center justify-center max-h-[75vh] overflow-auto">
        <img id="segPhotoImg" src="" alt="Evidencia de condición insegura" className="max-h-[70vh] w-auto object-contain rounded-md" />
      </div>
    </div>
  </div>

  
  <div id="appToast" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9998] hidden max-w-md w-[calc(100%-2rem)] rounded-lg bg-gray-900 dark:bg-blue-600 text-white text-xs font-semibold px-4 py-3 shadow-2xl text-center"></div>


  
  

    </>
  );
}
