// ============================================================================
// centro-operaciones.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */


export function Contenido() {
  return (
    <>

    
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      
      <div className="lg:col-span-4 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
        <div className="no-print relative">
          <label htmlFor="coEquipoInput" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Consultar equipo / TAG (MH)</label>
          <div className="flex gap-2">
            <input id="coEquipoInput" type="text" autoComplete="off" placeholder="Ej: MH2705 o escribe 27..." className="glass-input flex-1 rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-3 py-2 text-sm font-semibold uppercase mono mp-tabular text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-gray-300 dark:focus:border-gray-800" />
            <button id="coBtnLoad" type="button" aria-label="Buscar equipo" className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>{' '}
            </button>
          </div>
          <div id="coEquipoSuggest" className="hidden absolute left-0 right-0 top-full mt-1 z-30 max-h-60 overflow-y-auto rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 shadow-xl divide-y divide-gray-200 dark:divide-gray-800"></div>
        </div>

        <div id="coAssetCard" className="rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 p-3 space-y-1 text-xs text-gray-700 dark:text-gray-300">
          <div className="flex items-center justify-between">
            <span id="coAssetMh" className="text-base font-semibold text-gray-900 dark:text-gray-50">—</span>{' '}
            <span id="coAssetArea" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">Área —</span>{' '}
          </div>
          <div id="coAssetDesc" className="text-xs text-gray-700 dark:text-gray-300">Ingresa o selecciona un equipo MH para cruzar toda su información.</div>
          <div id="coAssetLinks" className="no-print pt-2 flex flex-wrap gap-1.5 text-xs">
            <a href="./ciclos.html" className="px-2 py-1 rounded-sm bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 hover:border-blue-400 text-gray-700 dark:text-gray-300 font-semibold">Ciclos</a>{' '}
            <a href="./hallazgos.html" className="px-2 py-1 rounded-sm bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 hover:border-blue-400 text-gray-700 dark:text-gray-300 font-semibold">Hallazgos</a>{' '}
            <a href="./control-sap.html" className="px-2 py-1 rounded-sm bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 hover:border-blue-400 text-gray-700 dark:text-gray-300 font-semibold">SAP</a>{' '}
            <a href="./mediciones-tag.html" className="px-2 py-1 rounded-sm bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 hover:border-blue-400 text-gray-700 dark:text-gray-300 font-semibold">Vibraciones</a>{' '}
            <a href="./analisis-aceite.html" className="px-2 py-1 rounded-sm bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 hover:border-blue-400 text-gray-700 dark:text-gray-300 font-semibold">Aceite</a>{' '}
            <a id="coLinkRufRul" href="#coRulSection" className="px-2 py-1 rounded-sm bg-cyan-50 dark:bg-cyan-400/10 border border-cyan-300 dark:border-cyan-400/30 hover:border-cyan-500 text-cyan-800 dark:text-cyan-300 font-semibold">RUF / RUL ↓</a>{' '}
          </div>
        </div>
      </div>

      
      <div className="lg:col-span-8 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
        <div id="coDecisionBanner" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div id="coHealthScore" className="score-ring mp-tabular w-14 h-14 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 flex flex-col items-center justify-center font-semibold text-xl shrink-0">{' '}
              —
            {' '}</div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Motor de correlación y decisiones</div>
              <div id="coDecisionTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Selecciona un equipo MH para iniciar el análisis 360°</div>
              <p id="coDecisionSub" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Cruza automáticamente vibraciones, temperaturas, tribología (aceite), hallazgos, ciclos y órdenes SAP.</p>
            </div>
          </div>
          <span id="coDecisionBadge" className="px-3 py-1.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">Sin equipo</span>{' '}
        </div>

        <div id="coRecsContainer" className="hidden grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3 space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">{' '}
              Correlación detectada entre técnicas
            {' '}</div>
            <ul id="coCorrelationsList" className="text-xs text-gray-700 dark:text-gray-300 space-y-1 list-disc pl-4"></ul>
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3 space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">{' '}
              Recomendaciones accionables
            {' '}</div>
            <ul id="coActionsList" className="text-xs text-gray-900 dark:text-gray-50 space-y-1 list-disc pl-4"></ul>
          </div>
        </div>
        <div id="coSaludPorQue" className="hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-3 space-y-1.5 text-xs text-gray-700 dark:text-gray-300" aria-live="polite">
          <div id="coSaludPorQueTitulo" className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">Índice de salud · por qué</div>
          <ul id="coSaludFactores" className="space-y-1"></ul>
        </div>
      </div>
    </section>

    
    <section id="coGlobalRangeSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-gray-900 dark:text-gray-50 uppercase tracking-wider text-xs">{' '}
            Ventana de tiempo
          {' '}</span>{' '}
          <span id="coRangeDataSpan" className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-300">{' '}
            Histórico: —
          {' '}</span>{' '}
          <input id="coGlobalPreset" type="hidden" defaultValue="6m" />
          <div id="coRangePills" className="no-print flex flex-wrap items-center gap-1" role="group" aria-label="Rango de tiempo de todos los gráficos">
            <button type="button" data-range-preset="all" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">Todo</button>
            <button type="button" data-range-preset="24h" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">24 h</button>
            <button type="button" data-range-preset="7d" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">7 d</button>
            <button type="button" data-range-preset="1m" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">30 d</button>
            <button type="button" data-range-preset="3m" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">90 d</button>
            <button type="button" data-range-preset="6m" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-cyan-700 text-white border border-cyan-600 transition">6m</button>
            <button type="button" data-range-preset="12m" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">1 año</button>
            <button type="button" data-range-preset="last6" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">Últ. 6 med.</button>
            <button type="button" data-range-preset="last12" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-cyan-500 transition">Últ. 12 med.</button>
          </div>
          <div className="mp-rango no-print flex items-center gap-1 bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2 py-0.5">
            <label htmlFor="coGlobalFrom" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Desde</label>
            <input id="coGlobalFrom" type="date" className="text-xs text-gray-900 dark:text-gray-50 bg-transparent focus:outline-hidden" />
            <label htmlFor="coGlobalTo" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Hasta</label>
            <input id="coGlobalTo" type="date" className="text-xs text-gray-900 dark:text-gray-50 bg-transparent focus:outline-hidden" />
            <button id="coGlobalClear" type="button" className="text-xs font-semibold text-gray-700 dark:text-gray-300 hover:underline px-1">Restablecer</button>
          </div>
        </div>
        <div className="mp-acciones no-print flex flex-wrap items-center gap-1.5">
          <input id="coChangeDate" type="date" title="Fecha del cambio / mantención" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1 text-xs text-gray-900 dark:text-gray-50" />
          <input id="coChangeNote" type="text" placeholder="Anotar cambio (ej. Cambio aceite / rodamiento)" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-1 text-xs text-gray-900 dark:text-gray-50 w-56" />
          <button id="coChangeAddBtn" type="button" className="px-3 py-1 rounded-lg bg-white dark:bg-gray-950 hover:bg-gray-50 dark:hover:bg-gray-900/50 text-gray-900 dark:text-gray-50 border border-gray-300 dark:border-gray-800 text-xs font-semibold transition">{' '}
            Anotar hito
          {' '}</button>
        </div>
      </div>
      <div id="coChangeList" className="hidden flex flex-wrap items-center gap-1.5 text-xs"></div>
    </section>

    
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Ciclo de monitoreo</span>{' '}
          <span id="kpiCicloBadge" className="mp-chip mp-chip--neutral text-xs">—</span>{' '}
        </div>
        <div id="kpiCicloVal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mp-tabular">—</div>
        <div id="kpiCicloSub" className="text-xs text-gray-600 dark:text-gray-400">Sin datos de ciclo</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Hallazgos</span>{' '}
          <span id="kpiHallBadge" className="mp-chip mp-chip--neutral text-xs">—</span>{' '}
        </div>
        <div id="kpiHallVal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mp-tabular">—</div>
        <div id="kpiHallSub" className="text-xs text-gray-600 dark:text-gray-400">Sin hallazgos activos</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Gestión SAP</span>{' '}
          <span id="kpiSapBadge" className="mp-chip mp-chip--neutral text-xs">—</span>{' '}
        </div>
        <div id="kpiSapVal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mp-tabular">—</div>
        <div id="kpiSapSub" className="text-xs text-gray-600 dark:text-gray-400">Sin órdenes SAP</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Vibraciones / °C</span>{' '}
          <span id="kpiVibBadge" className="mp-chip mp-chip--neutral text-xs">—</span>{' '}
        </div>
        <div id="kpiVibVal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mp-tabular">—</div>
        <div id="kpiVibSub" className="text-xs text-gray-600 dark:text-gray-400">Sin mediciones TAG</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Análisis de aceite</span>{' '}
          <span id="kpiOilBadge" className="mp-chip mp-chip--neutral text-xs">—</span>{' '}
        </div>
        <div id="kpiOilVal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mp-tabular">—</div>
        <div id="kpiOilSub" className="text-xs text-gray-600 dark:text-gray-400">Sin muestras de aceite</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>RUL estimado</span>{' '}
          <span id="kpiRulBadge" className="mp-chip mp-chip--neutral text-xs">—</span>{' '}
        </div>
        <div id="kpiRulVal" className="text-lg font-semibold text-gray-900 dark:text-gray-50 mp-tabular">—</div>
        <div className="flex items-center justify-between gap-1">
          <span id="kpiRulSub" className="text-xs text-gray-600 dark:text-gray-400 truncate">Requiere serie histórica</span>{' '}
          <a id="kpiRulLink" href="#coRulSection" className="text-xs font-semibold text-gray-700 dark:text-gray-300 hover:underline shrink-0">Ver curva ↓</a>{' '}
        </div>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">{' '}
            Gráfico cruzado multitécnica (hasta 5 variables)
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Superpone hasta 5 variables de Vibraciones/Temperatura/CF+ y Análisis de Aceite en la misma ventana de tiempo.</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-1.5 min-w-0">
          <button id="coBtnAutoCross" type="button" className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs">
            <i className="fa-solid fa-bolt mr-1" aria-hidden="true"></i>Cruce auto vib × aceite
          {' '}</button>
          <button id="coBtnTop5Oil" type="button" className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold transition shadow-xs">
            <i className="fa-solid fa-oil-can mr-1" aria-hidden="true"></i>Top 5 Aceite
          {' '}</button>
          <button id="coBtnTop5Vib" type="button" className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition shadow-xs">
            <i className="fa-solid fa-wave-square mr-1" aria-hidden="true"></i>Top 5 Vib / °C
          {' '}</button>
        </div>
      </div>
      <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-600 shrink-0"></span>{' '}
          <select id="coSeriesA" aria-label="Variable 1 del gráfico cruzado" className="glass-input w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0"></span>{' '}
          <select id="coSeriesB" aria-label="Variable 2 del gráfico cruzado" className="glass-input w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-purple-600 shrink-0"></span>{' '}
          <select id="coSeriesC" aria-label="Variable 3 del gráfico cruzado" className="glass-input w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-600 shrink-0"></span>{' '}
          <select id="coSeriesD" aria-label="Variable 4 del gráfico cruzado" className="glass-input w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0"></span>{' '}
          <select id="coSeriesE" aria-label="Variable 5 del gráfico cruzado" className="glass-input w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
        </div>
      </div>
      <div className="h-80 w-full">
        <canvas id="coCrossChart"></canvas>
      </div>
    </section>

    
    <section id="coTriaxialSection" className="hidden rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Tendencia triaxial X/Y/Z (Dynamox)</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Horizontal (X), axial (Y) y vertical (Z), máximo de cada día y sin los días con el equipo detenido. Usa la ventana de tiempo de arriba.</p>
        </div>
        <div className="no-print flex items-center gap-1.5 min-w-0">
          <label htmlFor="coTriaxialSelect" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Punto</label>
          <select id="coTriaxialSelect" className="glass-input rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
        </div>
      </div>
      <p id="coTriaxialResumen" className="text-xs text-gray-700 dark:text-gray-300" aria-live="polite"></p>
      <div className="h-72 w-full">
        <canvas id="coTriaxialChart" role="img" aria-label="Tendencia triaxial X, Y y Z del punto elegido"></canvas>
      </div>
    </section>

    
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">{' '}
              Radar de severidad integral 360° (6 dimensiones)
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400">Porcentaje de uso del límite crítico en cada técnica (0% óptimo · ≥100% sobre límite).</p>
          </div>
          <span id="coRadarSummary" className="text-xs font-semibold text-gray-700 dark:text-gray-300 sm:shrink-0">—</span>{' '}
        </div>
        <div className="h-72 w-full">
          <canvas id="coRadarChart"></canvas>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-bars-progress text-rose-700 dark:text-rose-400 mr-1.5" aria-hidden="true"></i>Top 10 variables más exigidas (% del límite)
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400">Ranking unificado de Vibración, Temperatura, CF+ y Aceite en el rango activo (línea roja = 100%).</p>
          </div>
          <span id="coVarsBarCount" className="text-xs font-semibold text-gray-700 dark:text-gray-300 shrink-0">—</span>{' '}
        </div>
        <div className="h-72 w-full">
          <canvas id="coVarsBarChart"></canvas>
        </div>
      </div>
    </section>

    
    <section id="coAllVarsSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">{' '}
            Matriz completa de variables del equipo
          {' '}</h2>
          <p id="coAllVarsSummary" className="text-xs text-gray-600 dark:text-gray-400">Cruce exhaustivo de cada punto vibratorio, temperatura y parámetro de lubricante en el rango seleccionado.</p>
        </div>
        <div id="coVarsFilterPills" className="no-print flex flex-wrap items-center gap-1 text-xs">
          <button type="button" data-var-filter="all" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-600 text-white border border-indigo-600 transition">Todas</button>
          <button type="button" data-var-filter="alert" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-rose-500 transition">Alteradas (≥70%)</button>
          <button type="button" data-var-filter="vib" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-sky-500 transition">Vibraciones / °C</button>
          <button type="button" data-var-filter="oil" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 hover:border-purple-500 transition">Aceite</button>
        </div>
      </div>
      <div id="coAllVarsTable" tabIndex={0} role="region" aria-label="Todas las variables del equipo" className="tr-desplazable mp-table-wrap overflow-x-auto max-h-96 overflow-y-auto text-xs text-gray-700 dark:text-gray-300">Consulta un equipo MH para listar todas sus variables.</div>
    </section>

    
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Hallazgos del equipo</h2>
          <a href="./hallazgos.html" className="text-xs font-semibold text-gray-700 dark:text-gray-300 hover:underline">Abrir hallazgos →</a>{' '}
        </div>
        <div id="coHallazgosTable" tabIndex={0} role="region" aria-label="Hallazgos del equipo" className="tr-desplazable mp-table-wrap overflow-x-auto text-xs text-gray-700 dark:text-gray-300">Sin equipo seleccionado.</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Órdenes SAP asociadas</h2>
          <a href="./control-sap.html" className="text-xs font-semibold text-gray-700 dark:text-gray-300 hover:underline">Abrir control SAP →</a>{' '}
        </div>
        <div id="coSapTable" tabIndex={0} role="region" aria-label="Gestión SAP del equipo" className="tr-desplazable mp-table-wrap overflow-x-auto text-xs text-gray-700 dark:text-gray-300">Sin equipo seleccionado.</div>
      </div>
    </section>

    
    <section id="coTimelineSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Hoja de vida</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Mediciones, muestras, hallazgos y órdenes del equipo, de lo más nuevo a lo más antiguo.</p>
        </div>
        <div id="coTimelineFiltros" className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar hoja de vida"></div>
      </div>
      <ol id="coTimeline" className="text-xs text-gray-700 dark:text-gray-300 space-y-0"><li>Consulta un equipo MH para ver su hoja de vida.</li></ol>
    </section>

    
    <section id="coRulSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">{' '}
            Proyección RUF / RUL predictiva (ISO 20816-3 y tribología)
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Proyección Lineal y Exponencial con rango de fechas configurable usando todos los datos reales de Vibraciones, Temperatura y Aceite.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select defaultValue="auto" id="coIsoGroup" aria-label="Grupo de máquina ISO 20816" className="glass-input rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50">
            <option value="auto">ISO según ficha del equipo</option>
            <option value="group1">Grupo 1 (&gt;300 kW)</option>
            <option value="group2">Grupo 2 (15–300 kW)</option>
          </select>
          <select defaultValue="auto" id="coIsoSupport" aria-label="Tipo de soporte ISO 20816" className="glass-input rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50">
            <option value="auto">Base según ficha</option>
            <option value="rigid">Base rígida</option>
            <option value="flexible">Base flexible</option>
          </select>
          <div className="flex items-center gap-1 bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2.5 py-1">
            <label htmlFor="coCollapseLimit" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Colapso Vib:</label>
            <input id="coCollapseLimit" type="number" step="0.5" min="2" defaultValue="11.0" className="w-14 text-xs font-semibold text-rose-700 dark:text-rose-400 mono text-center focus:outline-hidden" />
            <span className="text-xs text-gray-600 dark:text-gray-400">mm/s</span>{' '}
          </div>
        </div>
      </div>

      <div id="coDecisionBox" className="hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-3.5 space-y-2 text-xs text-gray-700 dark:text-gray-300" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">Decisión</span>{' '}
            <span id="coDecisionChip"></span>{' '}
          </div>
          <button id="coDecisionCopiar" type="button" className="no-print px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 hover:border-gray-300 dark:hover:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900/50 text-xs font-semibold text-gray-700 dark:text-gray-300">Copiar para jefatura</button>
        </div>
        <p id="coDecisionFrase" className="text-sm font-semibold text-gray-900 dark:text-gray-50"></p>
        <ul id="coDecisionRazones" className="list-disc pl-5 space-y-0.5"></ul>
        <div id="coDecisionPorQue" className="hidden space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Por qué subió el riesgo</p>
          <ul id="coDecisionFactores" className="space-y-1"></ul>
        </div>
        <p><strong className="text-gray-900 dark:text-gray-50">Qué hacer:</strong> <span id="coDecisionAccion"></span></p>
        <p id="coDecisionConfianza" className="text-xs text-gray-600 dark:text-gray-400"></p>
      </div>

      
      <div className="no-print rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2.5 flex flex-wrap items-center gap-2 text-xs">
        <div className="flex items-center gap-1.5 flex-1 min-w-[210px]">
          <label htmlFor="coRulSeries" className="text-xs font-semibold text-blue-700 dark:text-blue-400 shrink-0">Variable 1:</label>
          <select id="coRulSeries" className="glass-input flex-1 rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 max-w-[290px]"></select>
        </div>
        <div className="flex items-center gap-1 bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 rounded-lg px-2 py-1">
          <label htmlFor="coRulLimit" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Lím. 1:</label>
          <input id="coRulLimit" type="number" step="0.5" min="0.5" defaultValue="11" className="w-16 text-xs font-semibold text-rose-700 dark:text-rose-400 mono text-center focus:outline-hidden" />
        </div>
        <div className="flex items-center gap-1.5 flex-1 min-w-[210px]">
          <label htmlFor="coRulCrossSeries" className="text-xs font-semibold text-purple-700 dark:text-purple-400 shrink-0">Cruzar con:</label>
          <select id="coRulCrossSeries" className="glass-input flex-1 rounded-lg bg-white dark:bg-gray-950 border border-purple-300 dark:border-purple-400/30 px-2 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 max-w-[290px]"></select>
        </div>
        <div className="flex items-center gap-1 bg-white dark:bg-gray-950 border border-purple-300 dark:border-purple-400/30 rounded-lg px-2 py-1">
          <label htmlFor="coRulCrossLimit" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Lím. 2:</label>
          <input id="coRulCrossLimit" type="number" step="0.5" min="0.5" defaultValue="100" className="w-16 text-xs font-semibold text-purple-700 dark:text-purple-400 mono text-center focus:outline-hidden" />
        </div>
        <a href="#coGlobalRangeSection" id="coRulActiveRangePill" className="px-2.5 py-1 rounded-full bg-cyan-50 dark:bg-cyan-400/10 border border-cyan-200 dark:border-cyan-400/30 text-xs font-semibold text-cyan-800 dark:text-cyan-300 hover:border-cyan-400 transition shrink-0">{' '}
          Ventana: últimos 6 meses ↑
        {' '}</a>{' '}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3">
          <div className="text-xs font-semibold uppercase text-gray-600 dark:text-gray-400">Límites ISO 20816-3</div>
          <div id="coRulIsoZones" className="font-semibold text-gray-900 dark:text-gray-50 mt-1 mono">B/C: 4.5 · C/D: 7.1 mm/s</div>
          <div id="coRulDataCount" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">—</div>
        </div>
        <div className="rounded-lg border border-blue-200 dark:border-blue-400/30 bg-blue-50/60 dark:bg-blue-400/10 p-3">
          <div className="text-xs font-semibold uppercase text-blue-700 dark:text-blue-400">RUL Vibración</div>
          <div id="coRulVibVal" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5 mono">—</div>
          <div id="coRulVibSub" className="text-xs text-gray-700 dark:text-gray-300">Sin serie de vibraciones</div>
        </div>
        <div className="rounded-lg border border-purple-200 dark:border-purple-400/30 bg-purple-50/60 dark:bg-purple-400/10 p-3">
          <div className="text-xs font-semibold uppercase text-purple-700 dark:text-purple-400">RUL tribología (aceite)</div>
          <div id="coRulOilVal" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5 mono">—</div>
          <div id="coRulOilSub" className="text-xs text-gray-700 dark:text-gray-300">Sin serie de aceite</div>
        </div>
        <div className="rounded-lg border border-cyan-200 dark:border-cyan-400/30 bg-cyan-50/60 dark:bg-cyan-400/10 p-3">
          <div className="text-xs font-semibold uppercase text-cyan-800 dark:text-cyan-300">RUF &amp; ventana crítica</div>
          <div id="coRulMinVal" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5 mono">—</div>
          <div id="coRulMinSub" className="text-xs text-gray-700 dark:text-gray-300">Selecciona un equipo MH</div>
        </div>
      </div>

      <div id="coRufSummaryBox" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 px-3.5 py-2.5 text-xs text-gray-700 dark:text-gray-300">
        <strong className="text-gray-900 dark:text-gray-50">Dictamen RUF (modo de falla probable):</strong> <span id="coRufText">Consulta un equipo MH para evaluar tendencia y modo de falla.</span>{' '}
      </div>

      <div id="coMotoresBox" className="hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 px-3.5 py-3 text-xs text-gray-700 dark:text-gray-300" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-gray-900 dark:text-gray-50">Motores de análisis</strong>
          <span id="coMotoresEstado" className="mp-chip mp-chip--nodata text-xs">Sin dato</span>
        </div>
        <p className="mt-1 text-gray-600 dark:text-gray-400">Línea base por punto, cambios de aceite e intervenciones detectadas; el RUL usa solo el tramo vigente.</p>
        <div id="coMotoresChips" className="mt-2 flex flex-wrap gap-1.5"></div>
        <ul id="coMotoresRazones" className="mt-2 list-disc pl-4 space-y-0.5"></ul>
      </div>

      <div id="coAnomaliaBox" className="hidden rounded-lg border border-amber-300 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-300" role="status">
        <strong>Dynamox:</strong> <span id="coAnomaliaText"></span>{' '}
      </div>

      <div className="h-72 w-full">
        <canvas id="coRulChart"></canvas>
      </div>
    </section>

    
    <section id="coPanchaSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-robot text-cyan-700 dark:text-cyan-400 mr-1.5" aria-hidden="true"></i>Panch<span className="panchita-ia">I</span>t<span className="panchita-ia">A</span> · Correlación cruzada 360° (vibraciones × aceite × SAP)
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Cruza en un solo diagnóstico las series de vibraciones, aceite, hallazgos activos y órdenes SAP del equipo seleccionado.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button id="coPanchaRunBtn" type="button" className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold transition">
            <i className="fa-solid fa-wand-magic-sparkles mr-1.5" aria-hidden="true"></i>Analizar 360° con Panch<span className="panchita-ia">I</span>t<span className="panchita-ia">A</span>{' '}
          </button>
          <button id="coPanchaCopySapBtn" type="button" className="hidden rounded-lg bg-[var(--mp-surface-2)] border border-[var(--mp-border)] hover:border-[var(--mp-accent-border)] text-[var(--mp-text)] px-3 py-1.5 text-xs font-semibold transition">
            <i className="fa-solid fa-copy mr-1.5 text-[var(--mp-accent)]" aria-hidden="true"></i>Copiar borrador aviso SAP / OM
          {' '}</button>
        </div>
      </div>
      <div id="coPanchaResult" className="text-xs text-gray-600 dark:text-gray-400">Consulta un equipo MH y presiona "Analizar 360° con Pancha".</div>
    </section>

    
    <section id="coBadActorsSection" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card mp-card--crit p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-ranking-star text-rose-700 dark:text-rose-400 mr-1.5" aria-hidden="true"></i>Top 10 bad actors de planta (PdM × SAP)
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Priorización automática según reincidencia de hallazgos, ciclos acotados (bajo el estándar del área, 28 d) y backlog/reprogramaciones SAP. Haz clic en un equipo para abrir su vista 360°.</p>
        </div>
        <span id="coBadActorsBadge" className="mp-chip mp-chip--crit text-xs">Calculando…</span>{' '}
      </div>
      <div id="coBadActorsTable" tabIndex={0} role="region" aria-label="Ranking de planta" className="tr-desplazable mp-table-wrap overflow-x-auto text-xs text-gray-700 dark:text-gray-300">Cargando ranking de planta…</div>
    </section>

  
    </>
  );
}
