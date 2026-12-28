// ============================================================================
// mapa-planta.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */


export function Contenido() {
  return (
    <>

    
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Indicadores clave de criticidad">
      <article className="mp-card mp-card--info">
        <div className="mp-card__head">
          <h2 className="mp-card__title">Activos geolocalizados</h2>
          <span className="mp-chip mp-chip--info"><i className="fa-solid fa-map-pin" aria-hidden="true"></i> Cobertura</span>{' '}
        </div>
        <span id="kpiGeolocated" className="mp-metric mp-metric--info">0 / 0</span>{' '}
        <p id="kpiGeolocatedSub" className="mp-card__foot">0% con coordenadas asignadas</p>
      </article>

      <article className="mp-card mp-card--crit">
        <div className="mp-card__head">
          <h2 className="mp-card__title">Críticos activos</h2>
          <span className="mp-chip mp-chip--crit"><span className="mp-dot mp-dot--crit"></span> Rojo</span>{' '}
        </div>
        <span id="kpiCritical" className="mp-metric mp-metric--crit">0</span>{' '}
        <p id="kpiCriticalSub" className="mp-card__foot">Intervención inmediata requerida</p>
      </article>

      <article className="mp-card mp-card--warn">
        <div className="mp-card__head">
          <h2 className="mp-card__title">En Alerta</h2>
          <span className="mp-chip mp-chip--warn"><span className="mp-dot mp-dot--warn"></span> Ámbar</span>{' '}
        </div>
        <span id="kpiAlert" className="mp-metric mp-metric--warn">0</span>{' '}
        <p id="kpiAlertSub" className="mp-card__foot">Seguimiento preventivo activo</p>
      </article>

      <article id="kpiHealthCard" className="mp-card mp-card--ok">
        <div className="mp-card__head">
          <h2 className="mp-card__title">Salud general de planta</h2>
          <span id="kpiHealthChip" className="mp-chip mp-chip--ok"><i className="fa-solid fa-heart-pulse" aria-hidden="true"></i> Óptima</span>{' '}
        </div>
        <span id="kpiHealthPct" className="mp-metric mp-metric--ok">0%</span>{' '}
        <p id="kpiHealthSub" className="mp-card__foot">Activos en condición normal operativa</p>
      </article>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3.5 sm:p-4">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4">
          <label htmlFor="searchMhInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">
            <i className="fa-solid fa-magnifying-glass mr-1 text-sky-700 dark:text-sky-400" aria-hidden="true"></i>Buscar MH (salta al nivel y centra pin)
          {' '}</label>
          <div className="flex gap-1.5">
            <input id="searchMhInput" list="mapMhDatalist" type="text" placeholder="Ej. MH2401" autoComplete="off" className="flex-1 min-w-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold uppercase mono focus:outline-hidden focus:border-sky-500" />
            <datalist id="mapMhDatalist"></datalist>
            <button id="btnGoToMh" type="button" className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shrink-0">
              <i className="fa-solid fa-location-crosshairs mr-1" aria-hidden="true"></i>Ubicar
            {' '}</button>
          </div>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="filterAreaSelect" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Filtrar por área</label>
          <select id="filterAreaSelect" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-hidden focus:border-sky-500">
            <option value="ALL">Todas las áreas</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="filterCritSelect" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Filtrar por criticidad</label>
          <select id="filterCritSelect" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-hidden focus:border-sky-500">
            <option value="ALL">Todas las criticidades</option>
            <option value="CRITICO">🔴 Crítico</option>
            <option value="ALERTA">🟡 Alerta</option>
            <option value="NORMAL">🟢 Normal</option>
            <option value="DETENIDO">⚪ Detenido / sin datos</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="filterDynamoxSelect" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Capa sensores Dynamox</label>
          <select id="filterDynamoxSelect" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-hidden focus:border-sky-500">
            <option value="ALL">Todos los activos</option>
            <option value="WITH_SENSORS">📡 Solo con sensores Dynamox</option>
            <option value="ONLINE">🟢 Cobertura 100% en línea</option>
            <option value="MANUAL">🟠 Con sensores sin gateway (manual)</option>
            <option value="ALERT">🔴 Alerta Dynamox (Bat ≤ 50% o {'>'} 15d)</option>
          </select>
        </div>

        <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
          <span id="filterSummaryBadge" className="text-xs font-semibold mono text-gray-600 dark:text-gray-400">0 visibles</span>{' '}
          <button id="btnHeatmap" type="button" aria-pressed="false" className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition" title="Mapa de calor por criticidad">
            <i className="fa-solid fa-fire" aria-hidden="true"></i><span className="sr-only">Mapa de calor por criticidad</span>{' '}
          </button>
          <button id="btnResetFilters" type="button" className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition" title="Limpiar filtros">
            <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>{' '}
          </button>
        </div>
      </div>

      
      <div id="placeModeBar" className="hidden mt-3 pt-3 border-t border-amber-300/60 dark:border-amber-400/30 bg-amber-50/80 dark:bg-amber-500/10 rounded-lg p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <i className="fa-solid fa-crosshairs text-amber-700 dark:text-amber-400" aria-hidden="true"></i>{' '}
            <span>MODO UBICAR / EDITAR COORDENADAS ACTIVO — Selecciona un MH, elige su nivel y haz clic directamente en el mapa</span>{' '}
          </div>
          <button id="btnCancelPlaceMode" type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 border border-amber-300 dark:border-amber-400/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition">{' '}
            Salir de edición
          {' '}</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-5">
            <label htmlFor="placeMhSelect" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300 mb-1">Equipo MH a posicionar</label>
            <select id="placeMhSelect" className="w-full bg-white dark:bg-gray-950 border border-amber-300 dark:border-amber-400/30 rounded-lg px-2.5 py-2 text-xs font-semibold mono focus:outline-hidden focus:border-amber-500">
              <option value="">Seleccionar equipo MH…</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="placeLevelSelect" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300 mb-1">Nivel destino</label>
            <select defaultValue="0" id="placeLevelSelect" className="w-full bg-white dark:bg-gray-950 border border-amber-300 dark:border-amber-400/30 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-hidden focus:border-amber-500">
              <option value="3">Nivel +3 (altura superior)</option>
              <option value="2">Nivel +2 (plataformas)</option>
              <option value="1">Nivel +1 (elevado)</option>
              <option value="0">Nivel 0 — suelo / exterior (satélite)</option>
              <option value="-1">Nivel -1 (subterráneo N1)</option>
              <option value="-2">Nivel -2 (subterráneo profundo)</option>
            </select>
          </div>
          <div className="sm:col-span-4 flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer select-none">
              <input id="placeOnlyUnlocatedChk" type="checkbox" className="rounded-sm border-amber-400 text-amber-700 dark:text-amber-400 focus:ring-amber-500" />
              <span>Solo sin ubicar</span>{' '}
            </label>
            <span id="placeInstructionPill" className="ml-auto px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 text-gray-900">{' '}
              1 clic en mapa = guardar
            {' '}</span>{' '}
          </div>
        </div>
      </div>
    </section>

    
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">

      
      <aside className="xl:col-span-2 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3 space-y-2.5" aria-label="Selector vertical de niveles">
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-layer-group text-sky-700 dark:text-sky-400 mr-1" aria-hidden="true"></i>Niveles
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400">Corte vertical planta</p>
          </div>
          <span id="activeLevelTag" className="px-2 py-0.5 rounded-md text-xs font-semibold mono bg-sky-100 dark:bg-sky-400/10 text-sky-700 dark:text-sky-400">N0</span>{' '}
        </div>

        <div id="verticalLevelRail" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-1 gap-2">
          
        </div>

        <div className="pt-2 border-t border-gray-200 dark:border-gray-800 space-y-1.5 text-xs text-gray-600 dark:text-gray-400">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block"></span>Crítico</span>{' '}
            <span className="mono font-semibold">Pulso rojo</span>{' '}
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>Alerta</span>{' '}
            <span className="mono font-semibold">Ámbar</span>{' '}
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block"></span>Normal</span>{' '}
            <span className="mono font-semibold">Verde</span>{' '}
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gray-500 dark:bg-gray-700 inline-block"></span>Detenido / S.D.</span>{' '}
            <span className="mono font-semibold">Gris</span>{' '}
          </div>
        </div>
      </aside>

      
      <div className="xl:col-span-7 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span id="mapModeBadge" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-400/30">
              <i className="fa-solid fa-satellite mr-1" aria-hidden="true"></i>Nivel 0 · satelital esri world imagery
            {' '}</span>{' '}
            <span id="mapLevelCountBadge" className="text-xs font-semibold mono text-gray-600 dark:text-gray-400">0 pines en este nivel</span>{' '}
          </div>

          
          <div id="schematicControls" className="hidden flex flex-wrap items-center gap-1.5">
            <label className="cursor-pointer px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-400/10 hover:bg-sky-100 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-400/30 transition inline-flex items-center gap-1.5" title="Cargar imagen de plano (PNG, JPG, SVG) para este nivel">
              <i className="fa-solid fa-image" aria-hidden="true"></i>{' '}
              <span>Cargar plano piso</span>{' '}
              <input id="floorPlanFileInput" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" />
            </label>
            <button id="btnClearFloorPlan" type="button" className="hidden px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition" title="Quitar imagen de plano de este nivel">
              <i className="fa-solid fa-trash-can mr-1" aria-hidden="true"></i>Quitar plano
            {' '}</button>
          </div>
        </div>

        <div className="relative">
          <div id="plantMap" role="application" aria-label="Mapa interactivo multi-nivel de Mina Los Colorados"></div>
          <div id="mapCursorCoords" className="absolute bottom-2.5 left-2.5 z-[500] px-2.5 py-1 rounded-md bg-gray-900/80 text-gray-100 text-xs mono backdrop-blur-xs border border-white/15 pointer-events-none">{' '}
            Lat -28.29083 · lng -70.81222
          {' '}</div>
        </div>
      </div>

      
      <aside className="xl:col-span-3 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-4 min-h-[580px] flex flex-col" aria-label="Detalle del activo seleccionado">
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2.5">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-microchip text-sky-700 dark:text-sky-400 mr-1.5" aria-hidden="true"></i>Ficha del activo MH
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400">Haz clic en un pin para inspeccionar</p>
          </div>
          <button id="btnClearSelection" type="button" className="hidden px-2 py-1 rounded-md text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">{' '}
            Cerrar
          {' '}</button>
        </div>

        
        <div id="mhDetailEmpty" className="flex-1 flex flex-col gap-3">
          <div className="rounded-lg border border-dashed border-gray-300 dark:border-gray-800 p-4 text-center space-y-1.5">
            <i className="fa-solid fa-map-location-dot text-2xl text-sky-700 dark:text-sky-400" aria-hidden="true"></i>{' '}
            <p className="text-xs font-semibold text-gray-900 dark:text-gray-50">Selecciona un pin en el mapa</p>
            <p className="text-xs text-gray-600 dark:text-gray-400">Verás su área, nivel, componentes, último registro de bitácora y accesos directos al Informe OM y expediente.</p>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-rose-700 dark:text-rose-400">
              <i className="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>Atención prioritaria (crítico / alerta)
            {' '}</h3>
            <div id="quickPriorityList" className="space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
              <p className="text-xs text-gray-600 dark:text-gray-400">Cargando activos…</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              <i className="fa-solid fa-location-crosshairs mr-1" aria-hidden="true"></i>Pendientes de geolocalizar
            {' '}</h3>
            <div id="quickUnlocatedList" className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
              <p className="text-xs text-gray-600 dark:text-gray-400">Cargando…</p>
            </div>
          </div>
        </div>

        
        <div id="mhDetailCard" className="hidden flex-1 flex flex-col gap-3.5">
          <div className="rounded-lg p-3.5 border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span id="detailMhCode" className="text-lg font-semibold mono text-gray-900 dark:text-gray-50 block leading-none">MH----</span>{' '}
                <p id="detailMhDesc" className="text-xs text-gray-700 dark:text-gray-300 mt-1 wrap-break-word">—</p>
              </div>
              <span id="detailCritBadge" className="mp-chip mp-chip--neutral shrink-0">SIN DATOS</span>{' '}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-200 dark:border-gray-800 text-xs">
              <div>
                <span className="text-xs uppercase font-semibold text-gray-600 dark:text-gray-400 block">Área</span>{' '}
                <span id="detailArea" className="font-semibold text-gray-900 dark:text-gray-50">—</span>{' '}
              </div>
              <div>
                <span className="text-xs uppercase font-semibold text-gray-600 dark:text-gray-400 block">Nivel vertical</span>{' '}
                <span id="detailLevel" className="font-semibold text-gray-900 dark:text-gray-50">—</span>{' '}
              </div>
              <div className="col-span-2">
                <span className="text-xs uppercase font-semibold text-gray-600 dark:text-gray-400 block">Coordenadas guardadas</span>{' '}
                <span id="detailCoords" className="font-mono text-xs text-gray-700 dark:text-gray-300">Sin coordenadas</span>{' '}
              </div>
            </div>
          </div>

          
          <div className="grid grid-cols-2 gap-2">
            <a id="btnOpenInformeOm" href="./informes-om.html" className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold text-center transition flex items-center justify-center gap-1.5">
              <i className="fa-solid fa-file-shield" aria-hidden="true"></i>{' '}
              <span>Informe OM</span>{' '}
            </a>{' '}
            <button id="btnOpenExpediente" type="button" className="px-3 py-2 rounded-lg bg-gray-900 hover:bg-gray-700 dark:bg-gray-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5">
              <i className="fa-solid fa-folder-open" aria-hidden="true"></i>{' '}
              <span>Expediente</span>{' '}
            </button>
          </div>

          
          <div data-roles="administrador,analista" className="rounded-lg border border-gray-200 dark:border-gray-800 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="detailCritQuickSelect" className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Criticidad en RTDB</label>
              <button id="btnRepositionSelected" type="button" className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline">
                <i className="fa-solid fa-location-dot mr-1" aria-hidden="true"></i>Reubicar pin
              {' '}</button>
            </div>
            <div className="flex gap-1.5">
              <select id="detailCritQuickSelect" className="flex-1 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2 py-1.5 text-xs font-semibold">
                <option value="NORMAL">🟢 NORMAL</option>
                <option value="ALERTA">🟡 ALERTA</option>
                <option value="CRITICO">🔴 CRÍTICO</option>
                <option value="DETENIDO">⚪ Detenido / sin datos</option>
              </select>
              <button id="btnSaveQuickCrit" type="button" data-write-action="1" className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition" title="Guardar criticidad en activos_criticos/{MH}">{' '}
                Guardar
              {' '}</button>
            </div>
          </div>

          
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                <i className="fa-solid fa-cubes text-sky-700 dark:text-sky-400 mr-1" aria-hidden="true"></i>Componentes (<span id="detailCompCount">0</span>)
              {' '}</h3>
            </div>
            <div id="detailCompList" className="space-y-1.5 max-h-[165px] overflow-y-auto pr-1">
              
            </div>
          </div>

          
          <div className="space-y-1.5 mt-auto">
            <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              <i className="fa-solid fa-book-medical text-sky-700 dark:text-sky-400 mr-1" aria-hidden="true"></i>Último registro de bitácora
            {' '}</h3>
            <div id="detailLastBitacora" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2.5 text-xs text-gray-700 dark:text-gray-300">{' '}
              Sin registros en bitácora.
            {' '}</div>
          </div>

          
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                <i className="fa-solid fa-tower-broadcast text-blue-700 dark:text-blue-400 mr-1" aria-hidden="true"></i>Sensores Dynamox
              {' '}</h3>
              <a href="./sensores-dynamox.html" className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">Abrir módulo →</a>{' '}
            </div>
            <div id="detailDynamoxBox" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2.5 text-xs text-gray-700 dark:text-gray-300">{' '}
              Sin sensores Dynamox registrados en este equipo.
            {' '}</div>
          </div>
        </div>
      </aside>
    </section>

    
    <section className="space-y-4" aria-label="Estadísticas de concentración de criticidad">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-chart-column text-sky-700 dark:text-sky-400 mr-1.5" aria-hidden="true"></i>Dashboard de concentración crítica en vivo
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Ranking automático de áreas por concentración de equipos Críticos y en Alerta, más distribución por nivel vertical.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          
          <div id="mostCriticalAreaBox" className="px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-400/30 bg-rose-50 dark:bg-rose-400/10 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center text-xs shrink-0">
              <i className="fa-solid fa-fire-flame-curved" aria-hidden="true"></i>{' '}
            </span>{' '}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">Área más crítica</p>
              <p id="mostCriticalAreaValue" className="text-xs font-semibold text-gray-900 dark:text-gray-50 truncate">Sin alertas activas</p>
            </div>
          </div>

          <button id="btnExportPdfSection" type="button" className="px-3.5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-lg shadow-emerald-600/20 transition flex items-center gap-2">
            <i className="fa-regular fa-file-pdf" aria-hidden="true"></i>{' '}
            <span>Exportar resumen criticidad por área (PDF)</span>{' '}
          </button>
        </div>
      </div>

      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">Ranking de áreas con mayor concentración crítica</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">Barras apiladas ordenadas de mayor a menor según equipos Críticos (Rojo) y en Alerta (Ámbar)</p>
            </div>
            <span id="chartAreasCountBadge" className="px-2 py-0.5 rounded-md text-xs font-semibold mono bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">0 áreas</span>{' '}
          </div>
          <div className="relative h-[300px] w-full">
            <canvas id="chartAreaRanking"></canvas>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">Distribución por nivel vertical</h3>
            <p className="text-xs text-gray-600 dark:text-gray-400">Concentración en subterráneo (-2, -1), suelo (0) y altura (+1 a +3)</p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2.5 text-center">
              <span className="text-xs font-semibold uppercase text-gray-600 dark:text-gray-400 block">Altura (+1/+3)</span>{' '}
              <span id="vertAlturaCrit" className="text-base font-semibold mono text-rose-700 dark:text-rose-400">0</span>{' '}
              <span className="text-xs text-gray-600 dark:text-gray-400 block">Crít · <strong id="vertAlturaAlert" className="text-amber-700 dark:text-amber-400 mono">0</strong> Alerta</span>{' '}
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2.5 text-center">
              <span className="text-xs font-semibold uppercase text-gray-600 dark:text-gray-400 block">Suelo (0)</span>{' '}
              <span id="vertSueloCrit" className="text-base font-semibold mono text-rose-700 dark:text-rose-400">0</span>{' '}
              <span className="text-xs text-gray-600 dark:text-gray-400 block">Crít · <strong id="vertSueloAlert" className="text-amber-700 dark:text-amber-400 mono">0</strong> Alerta</span>{' '}
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-2.5 text-center">
              <span className="text-xs font-semibold uppercase text-gray-600 dark:text-gray-400 block">Subt. (-1/-2)</span>{' '}
              <span id="vertSubtCrit" className="text-base font-semibold mono text-rose-700 dark:text-rose-400">0</span>{' '}
              <span className="text-xs text-gray-600 dark:text-gray-400 block">Crít · <strong id="vertSubtAlert" className="text-amber-700 dark:text-amber-400 mono">0</strong> Alerta</span>{' '}
            </div>
          </div>

          <div className="relative h-[195px] w-full">
            <canvas id="chartVerticalLevels"></canvas>
          </div>
        </div>
      </div>

      
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">Tabla resumen de criticidad por área</h3>
          <span className="text-xs text-gray-600 dark:text-gray-400">Haz clic en un área para filtrar el mapa</span>{' '}
        </div>
        <div tabIndex={0} role="region" aria-label="Ranking de concentración crítica por área" className="tr-desplazable mp-table-wrap">
          <table className="mp-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Área</th>
                <th className="text-center">Total MH</th>
                <th className="text-center">Geolocalizados</th>
                <th className="text-center">Críticos (rojo)</th>
                <th className="text-center">Alerta (ámbar)</th>
                <th className="text-center">Normal (verde)</th>
                <th className="text-center">Detenido / S.D.</th>
                <th className="text-center">% Concentración crít + alerta</th>
              </tr>
            </thead>
            <tbody id="areaRankingTableBody">
              <tr>
                <td colSpan={9} className="text-center py-6 text-gray-600 dark:text-gray-400">Cargando estadísticas desde Firebase…</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

  
    </>
  );
}

export function Modales() {
  return (
    <>

  
  <div id="expedienteModal" className="hidden fixed inset-0 z-[10000] bg-gray-950/60 backdrop-blur-xs flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="expModalTitle" className="w-full max-w-2xl max-h-[88vh] rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] border-t-4 border-t-sky-600 flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-400">Expediente de activo crítico</p>
          <h2 id="expModalTitle" className="text-base font-semibold mono text-gray-900 dark:text-gray-50">MH----</h2>
        </div>
        <button id="btnCloseExpModal" type="button" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center justify-center" aria-label="Cerrar expediente">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>
      <div id="expModalBody" className="p-5 overflow-y-auto space-y-4 text-xs">
        
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-800">
        <a id="expLinkHallazgos" href="./hallazgos.html" className="px-3 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-gray-900 transition">
          <i className="fa-solid fa-clipboard-check mr-1" aria-hidden="true"></i>Ir a Hallazgos
        {' '}</a>{' '}
        <a id="expLinkInformeOm" href="./informes-om.html" className="px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition">
          <i className="fa-solid fa-file-shield mr-1" aria-hidden="true"></i>Abrir informe OM
        {' '}</a>{' '}
        <button id="btnCloseExpModalFoot" type="button" className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">{' '}
          Cerrar
        {' '}</button>
      </div>
    </div>
  </div>

  

  

    </>
  );
}
