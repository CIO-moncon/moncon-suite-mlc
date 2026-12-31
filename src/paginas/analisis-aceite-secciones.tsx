// ============================================================================
// analisis-aceite.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */


export function Contenido() {
  return (
    <>

    
    <div id="oilEmergenteBanner" className="space-y-2"></div>

    <details id="oilHistoryBoard" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4">
      <summary className="cursor-pointer select-none flex flex-wrap items-center justify-between gap-3 list-none">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-clipboard-list text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Histórico de análisis subidos — control de avisos y seguimiento
          {' '}</span>{' '}
          <span id="oilHistBadgeCrit" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-400/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-400/30">0 Aviso A2</span>{' '}
          <span id="oilHistBadgeWarn" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-400/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30">0 Seguimiento A1</span>{' '}
          <span id="oilHistBadgeNorm" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30">0 Normal</span>{' '}
        </div>
        <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">Clic para ver / filtrar <i className="fa-solid fa-chevron-down ml-1" aria-hidden="true"></i></span>{' '}
      </summary>

      <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div id="oilHistFilters" className="flex flex-wrap items-center gap-1.5">
            <button type="button" data-hfilter="all" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-600 text-white transition">Todos</button>
            <button type="button" data-hfilter="critico" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-400/10 hover:bg-rose-100 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-400/30 transition">Requiere aviso (A2)</button>
            <button type="button" data-hfilter="alerta" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-400/10 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30 transition">Requiere seguimiento (A1)</button>
            <button type="button" data-hfilter="normal" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-400/10 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-400/30 transition">Normal</button>
            <button type="button" data-hfilter="today" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition">Subidos hoy</button>
          </div>
          <span id="oilHistCountLabel" className="text-xs font-semibold text-gray-600 dark:text-gray-400">—</span>{' '}
        </div>

        <div tabIndex={0} role="region" aria-label="Histórico de análisis subidos (desliza para ver más)" className="tr-desplazable overflow-x-auto max-h-80 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-800">
          <table className="w-full text-xs text-left border-collapse" data-no-auto-paginate="true">
            <thead className="sticky top-0 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-300">
              <tr>
                <th className="py-2 px-2.5">Equipo (MH)</th>
                <th className="py-2 px-2.5">Componente</th>
                <th className="py-2 px-2 text-center">Últ. Muestra</th>
                <th className="py-2 px-2 text-center">Fe / Si / ISO</th>
                <th className="py-2 px-2 text-center">Acción requerida</th>
                <th className="py-2 px-2 text-center">Aviso SAP</th>
                <th className="py-2 px-2 text-right">Ver</th>
              </tr>
            </thead>
            <tbody id="oilHistTableBody" className="divide-y divide-gray-200 dark:divide-gray-800 bg-white dark:bg-gray-950">
              <tr><td colSpan={7} className="py-4 text-center text-gray-600 dark:text-gray-400">Cargando histórico de análisis...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </details>

    
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-4 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-5 space-y-4">
        <div className="relative">
          <label htmlFor="oilEquipoInput" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Equipo / TAG (MH)</label>
          <input id="oilEquipoInput" type="text" autoComplete="off" placeholder="Ej: MH2705 o sube un Excel..." className="glass-input w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-3 py-2 text-sm font-semibold uppercase mono mp-tabular text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-cyan-500" />
          <div id="oilEquipoSuggest" className="hidden absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 shadow-xl divide-y divide-gray-200 dark:divide-gray-800"></div>
        </div>

        <div>
          <label htmlFor="oilCompSelect" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Componente (hoja Excel)</label>
          <select id="oilCompSelect" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50">
            <option value="">Sube un Excel o selecciona un equipo...</option>
          </select>
        </div>

        <div>
          <label htmlFor="oilSampleSelect" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Muestra histórica (fecha / N° muestra)</label>
          <select id="oilSampleSelect" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-2 text-xs text-gray-900 dark:text-gray-50">
            <option value="">Sin muestras cargadas</option>
          </select>
        </div>

        <div className="rounded-lg bg-blue-50/70 dark:bg-blue-400/10 border border-blue-200 dark:border-blue-400/30 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="oilWindowPreset" className="text-xs font-semibold text-blue-900 dark:text-blue-300">
              <i className="fa-solid fa-calendar-days mr-1 text-blue-700 dark:text-blue-400" aria-hidden="true"></i>Ventana de análisis
            {' '}</label>
            <span id="oilWindowCount" className="text-xs font-semibold text-blue-700 dark:text-blue-400">—</span>{' '}
          </div>
          <div id="oilExcelDateSpan" className="text-xs text-gray-700 dark:text-gray-300 font-medium">{' '}
            Rango en Excel: —
          {' '}</div>
          <select defaultValue="12m" id="oilWindowPreset" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-blue-200 dark:border-blue-400/30 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50">
            <option value="2026">Año 2026 (todas las muestras 2026)</option>
            <option value="6m">Últimos 6 meses</option>
            <option value="12m">Último año (12 meses)</option>
            <option value="24m">Últimos 2 años</option>
            <option value="all">Todo el historial</option>
            <option value="custom">Rango de fechas del Excel</option>
            <option value="exact">Fechas exactas (selección manual)</option>
          </select>

          <div id="oilRangeControls" className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label htmlFor="oilExcelFrom" className="block text-xs font-semibold text-gray-600 dark:text-gray-400">Desde (Excel)</label>
                <select id="oilExcelFrom" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-1.5 py-1 text-xs text-gray-900 dark:text-gray-50">
                  <option value="">Inicio</option>
                </select>
              </div>
              <div>
                <label htmlFor="oilExcelTo" className="block text-xs font-semibold text-gray-600 dark:text-gray-400">Hasta (Excel)</label>
                <select id="oilExcelTo" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-1.5 py-1 text-xs text-gray-900 dark:text-gray-50">
                  <option value="">Fin</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label htmlFor="oilDateFrom" className="block text-xs font-semibold text-gray-600 dark:text-gray-400">Desde (calendario)</label>
                <input id="oilDateFrom" type="date" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-1.5 py-1 text-xs text-gray-900 dark:text-gray-50" />
              </div>
              <div>
                <label htmlFor="oilDateTo" className="block text-xs font-semibold text-gray-600 dark:text-gray-400">Hasta (calendario)</label>
                <input id="oilDateTo" type="date" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-1.5 py-1 text-xs text-gray-900 dark:text-gray-50" />
              </div>
            </div>
          </div>

          <div id="oilExactDatesBox" className="hidden space-y-1.5 pt-1 border-t border-blue-200/80 dark:border-blue-400/30">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-blue-900 dark:text-blue-300">Elige fechas exactas del Excel:</span>{' '}
              <div className="flex items-center gap-1.5">
                <button id="oilExactLast5" type="button" className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">Últimas 5</button>
                <button id="oilExactAll" type="button" className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline">Todas</button>
                <button id="oilExactClear" type="button" className="text-xs font-semibold text-gray-600 dark:text-gray-400 hover:underline">Limpiar</button>
              </div>
            </div>
            <div id="oilExactDatesList" className="max-h-36 overflow-y-auto flex flex-wrap gap-1 p-1.5 rounded-lg bg-white dark:bg-gray-950 border border-blue-200 dark:border-blue-400/30"></div>
          </div>
        </div>

        <div id="oilCompMeta" className="rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 p-2.5 text-xs text-gray-700 dark:text-gray-300 space-y-1">
          <div><strong>Lubricante:</strong> <span id="oilMetaLub">—</span> · <strong>Litros:</strong> <span id="oilMetaLitros">—</span></div>
          <div><strong>Área:</strong> <span id="oilMetaArea">—</span> · <strong>Equipo:</strong> <span id="oilMetaTagEq">—</span></div>
        </div>
      </div>

      
      <div className="lg:col-span-8 rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-5 space-y-4">
        <div id="oilVerdictBanner" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Diagnóstico automático de tribología</div>
            <div id="oilVerdictTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Carga un Excel histórico de análisis de aceite</div>
            <p id="oilVerdictSub" className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">El sistema detectará automáticamente todas las hojas, fechas, límites y variaciones respecto a la muestra anterior.</p>
          </div>
          <span id="oilVerdictBadge" className="mp-chip mp-chip--neutral px-3 py-1.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">SIN DATOS</span>{' '}
        </div>

        
        <div id="oilFindingsBox" className="hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3 space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">
            <i className="fa-solid fa-magnifying-glass-chart text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Resumen de hallazgos y variaciones vs. muestra anterior
          {' '}</div>
          <ul id="oilFindingsList" className="text-xs text-gray-700 dark:text-gray-300 space-y-1 list-disc pl-4"></ul>
        </div>

        
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">
              <i className="fa-solid fa-stethoscope text-cyan-700 dark:text-cyan-400 mr-1.5" aria-hidden="true"></i>Análisis técnico y recomendación
            {' '}</div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="oilDiagMode" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Condición:</label>
              <select id="oilDiagMode" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50">
                <option value="auto">Automático (según datos)</option>
                <option value="normal">Normal</option>
                <option value="alerta">Seguimiento / alerta</option>
                <option value="critico">Crítico</option>
              </select>
              <label htmlFor="oilTipoAviso" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Tipo aviso:</label>
              <select id="oilTipoAviso" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50">
                <option value="auto">Automático</option>
                <option value="SIN AVISO">Sin Aviso</option>
                <option value="AVISO A1">Aviso A1</option>
                <option value="AVISO A2">Aviso A2</option>
                <option value="CONTRAMUESTRA">Contramuestra</option>
                <option value="CAMBIO DE ACEITE">Cambio de Aceite</option>
                <option value="FILTRACIÓN">Filtración / Diálisis</option>
                <option value="SEGUIMIENTO">Seguimiento</option>
              </select>
              <button id="oilDiagRegen" type="button" className="rounded-lg bg-white dark:bg-gray-950 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-300 dark:border-gray-800 px-2.5 py-1 text-xs font-semibold text-gray-700 dark:text-gray-300 transition">
                <i className="fa-solid fa-rotate mr-1 text-blue-700 dark:text-blue-400" aria-hidden="true"></i>Regenerar
              {' '}</button>
              <button id="oilDiagPanchaBtn" type="button" className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 text-xs font-semibold transition">
                <i className="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>Panch<span className="panchita-ia">I</span>t<span className="panchita-ia">A</span> · Lubricantes
              {' '}</button>
            </div>
          </div>
          <div id="oilDiagPanchaStatus" className="hidden text-xs font-semibold text-[var(--status-warn)]"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="oilDiagAnalysis" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Análisis técnico</label>
              <textarea id="oilDiagAnalysis" rows={4} placeholder="Se genera automáticamente al cargar una muestra..." className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-2 text-xs text-gray-900 dark:text-gray-50 leading-relaxed focus:outline-hidden focus:border-blue-500"></textarea>
            </div>
            <div>
              <label htmlFor="oilDiagRecommendation" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Recomendación</label>
              <textarea id="oilDiagRecommendation" rows={4} placeholder="Acciones sugeridas de mantenimiento / monitoreo..." className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2.5 py-2 text-xs text-gray-900 dark:text-gray-50 leading-relaxed focus:outline-hidden focus:border-blue-500"></textarea>
            </div>
          </div>
        </div>

        
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          <div>
            <label htmlFor="oilFecha" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Fecha Muestra</label>
            <input id="oilFecha" type="date" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div>
            <label htmlFor="oilMuestraNro" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Muestra N°</label>
            <input id="oilMuestraNro" type="text" placeholder="Ej: 1815" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div>
            <label htmlFor="oilHorasAceite" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Hrs Aceite</label>
            <input id="oilHorasAceite" type="text" placeholder="SINREG" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div>
            <label htmlFor="oilHorasComp" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Hrs Comp.</label>
            <input id="oilHorasComp" type="text" placeholder="SINREG" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div>
            <label htmlFor="oilAvisoSap" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Aviso SAP</label>
            <input id="oilAvisoSap" type="text" placeholder="Ej: 15542335" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div>
            <label htmlFor="oilCondicion" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Condición</label>
            <input id="oilCondicion" type="text" placeholder="Normal / Alerta" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
          </div>
          <div className="col-span-2 sm:col-span-6">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700 dark:text-cyan-400 cursor-pointer select-none">
              <input id="oilBaselineCheck" type="checkbox" className="rounded-sm border-gray-300 dark:border-gray-800" />
              <span>Marcar muestra como Nueva Línea Base (cambio de aceite / componente; reinicia comparación Δ)</span>{' '}
            </label>
          </div>
        </div>
      </div>
    </section>

    
    <div id="oilComponentTabs" className="hidden flex flex-wrap items-center gap-1.5 border-b border-gray-200 dark:border-gray-800 pb-2"></div>

    
    <div id="oilEditBar" className="hidden flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-300 bg-blue-50 px-4 py-3 text-xs text-blue-950 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-100">
      <div className="flex items-center gap-2 font-medium">
        <i className="fa-solid fa-pen-to-square text-blue-700 dark:text-blue-400" aria-hidden="true"></i>
        <span id="oilEditBarText">Modo edición activo — corrige errores de tipeo en la muestra y presiona Guardar cambios.</span>
      </div>
      <div className="flex items-center gap-2">
        <button id="oilBtnEditCancel" type="button" className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800">Cancelar</button>
        <button id="oilBtnEditSave" type="button" className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"><i className="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>Guardar cambios</span></button>
      </div>
    </div>

    <div id="oilGroupsContainer" className="space-y-4"></div>

    <div id="oilIntervencionesWrap"></div>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-wrench text-amber-700 dark:text-amber-400 mr-1.5" aria-hidden="true"></i>Historial de intervenciones (cambio de aceite / cambio de reductor)
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Registra cuándo se cambió el aceite o el reductor/componente para contextualizar las tendencias y graficar desde esa fecha.</p>
        </div>
        <span id="oilEventsCount" className="text-xs font-semibold text-gray-600 dark:text-gray-400">0 eventos</span>{' '}
      </div>

      <div data-roles="administrador,analista" className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-lg p-3">
        <div className="sm:col-span-3">
          <label htmlFor="oilEventDate" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Fecha del evento</label>
          <input id="oilEventDate" type="date" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="oilEventType" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Tipo de intervención</label>
          <select id="oilEventType" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50">
            <option value="cambio_aceite">Cambio de Aceite</option>
            <option value="cambio_reductor">Cambio de reductor / componente</option>
            <option value="filtracion">Filtración / Diálisis</option>
          </select>
        </div>
        <div className="sm:col-span-4">
          <label htmlFor="oilEventNote" className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-0.5">Observación / OT SAP (opcional)</label>
          <input id="oilEventNote" type="text" placeholder="Ej: Cambio completo 200L Spartan 320 · OT 4001234" className="w-full rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-2 py-1.5 text-xs text-gray-900 dark:text-gray-50" />
        </div>
        <div className="sm:col-span-2">
          <button id="oilEventAddBtn" type="button" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-3 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5">
            <i className="fa-solid fa-plus" aria-hidden="true"></i>{' '}
            <span>Registrar</span>{' '}
          </button>
        </div>
      </div>

      <div id="oilEventsList" className="flex flex-wrap gap-2 text-xs text-gray-600 dark:text-gray-400">
        <span>Sin eventos registrados para este componente.</span>{' '}
      </div>

      <div id="oilMotoresBox" className="hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 px-3.5 py-3 text-xs text-gray-700 dark:text-gray-300" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-gray-900 dark:text-gray-50">Tendencia del componente</strong>
          <span id="oilMotoresEstado" className="mp-chip mp-chip--nodata text-xs">Sin dato</span>
        </div>
        <p className="mt-1 text-gray-600 dark:text-gray-400">Cambios de aceite confirmados por una OM de Control SAP o detectados por la química (aunque no estén registrados), viscosidad nominal, ciclo vigente y límites estadísticos del componente. La historia anterior se conserva.</p>
        <div id="oilMotoresChips" className="mt-2 flex flex-wrap gap-1.5"></div>
        <ul id="oilMotoresRazones" className="mt-2 list-disc pl-4 space-y-0.5"></ul>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] mp-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-chart-line text-emerald-700 dark:text-emerald-400 mr-1.5" aria-hidden="true"></i>Tendencia histórica por variable
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400">Grafica por ventana activa o define un rango de fechas propio directamente en el gráfico.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select id="oilChartVar" aria-label="Variable del gráfico" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-3 py-1.5 text-xs font-semibold text-gray-900 dark:text-gray-50"></select>
          <select defaultValue="10" id="oilChartRange" aria-label="Rango del gráfico" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-3 py-1.5 text-xs text-gray-900 dark:text-gray-50">
            <option value="10">Últimas 10 muestras</option>
            <option value="20">Últimas 20 muestras</option>
            <option value="50">Últimas 50 muestras</option>
            <option value="0">Todas las del rango</option>
          </select>
          <div className="mp-rango flex items-center gap-1.5 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-lg px-2 py-1">
            <label htmlFor="oilChartFrom" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Desde</label>
            <input id="oilChartFrom" type="date" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-1.5 py-0.5 text-xs text-gray-900 dark:text-gray-50" />
            <label htmlFor="oilChartTo" className="text-xs font-semibold text-gray-600 dark:text-gray-400">Hasta</label>
            <input id="oilChartTo" type="date" className="rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-800 px-1.5 py-0.5 text-xs text-gray-900 dark:text-gray-50" />
            <button id="oilChartClearRange" type="button" title="Usar ventana activa" className="text-xs font-semibold text-gray-700 dark:text-gray-300 hover:underline px-1">Limpiar</button>
          </div>
        </div>
      </div>
      <div className="h-72 w-full">
        <canvas id="oilTrendChart"></canvas>
      </div>
    </section>

  
    </>
  );
}

export function Modales() {
  return (
    <>

  
  <div id="oilBatchPdfModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="bg-white dark:bg-gray-950 rounded-lg border border-gray-200 dark:border-gray-800 shadow-2xl w-full max-w-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-layer-group text-emerald-700 dark:text-emerald-400 mr-1.5" aria-hidden="true"></i>PDF consolidado Multi-Equipo
          {' '}</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Selecciona los equipos que deseas incluir o filtra los subidos/actualizados hoy.</p>
        </div>
        <button id="oilBatchClose" type="button" aria-label="Cerrar" className="text-gray-600 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 p-1 rounded-lg">
          <i className="fa-solid fa-xmark text-base" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button id="oilBatchTodayBtn" type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-400/10 hover:bg-blue-100 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-400/30 transition">
            <i className="fa-solid fa-calendar-day mr-1" aria-hidden="true"></i>Subidos hoy
          {' '}</button>
          <button id="oilBatchAllBtn" type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition">Todos</button>
          <button id="oilBatchNoneBtn" type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-800 transition">Limpiar</button>
        </div>
        <span id="oilBatchSelCount" className="text-xs font-semibold text-gray-600 dark:text-gray-400">0 seleccionados</span>{' '}
      </div>

      <div id="oilBatchList" className="max-h-72 overflow-y-auto divide-y divide-gray-200 dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 p-1 text-xs">
        <div className="p-3 text-center text-gray-600 dark:text-gray-400">Cargando equipos desde Firebase...</div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button id="oilBatchCancel" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 transition">Cancelar</button>
        <button id="oilBatchGenerate" type="button" className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 transition flex items-center gap-1.5">
          <i className="fa-regular fa-file-pdf" aria-hidden="true"></i>{' '}
          <span>Generar PDF</span>{' '}
        </button>
      </div>
    </div>
  </div>

  
  

    </>
  );
}
