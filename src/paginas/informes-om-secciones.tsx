// ============================================================================
// informes-om.html — contenido de <main> y diálogos, generado desde el marcado de main
// (tools/gen-tanda3.py + tools/html-a-jsx.py: clases slate → gris Tremor con variantes dark:,
// colores de aviso a tono 700 opaco para AA) y revisado a mano. Mismos id, data-*, <canvas> y
// funciones globales (onclick de main → onClick que llama la misma función de window).
// ============================================================================
/* eslint-disable */


export function Contenido() {
  return (
    <>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
        <div>
          <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-gears text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>1. Identificación del activo crítico (MH) y orden de mantenimiento (OM SAP)
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{' '}
            Ingresa o selecciona un código <code className="mono">MH</code> para autocompletar su área, componentes y línea base desde <code className="mono">activos_criticos/{'{'}MH{'}'}</code>.
          {' '}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span id="currentMhCycleBadge" className="hidden"></span>{' '}
          <span id="assetsLoadedBadge" className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-400/30 mono">0 activos en RTDB</span>{' '}
          <button id="btnNuevoInformeLimpio" type="button" className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition" title="Limpiar lecturas actuales para iniciar una nueva medición del equipo">
            <i className="fa-solid fa-rotate-left mr-1" aria-hidden="true"></i>Limpiar lecturas
          {' '}</button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        
        <div className="lg:col-span-1">
          <label htmlFor="mhInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Código equipo (MH) *</label>
          <div className="relative">
            <input id="mhInput" list="mhDatalist" type="text" placeholder="Ej. MH2401" autoComplete="off" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
            <datalist id="mhDatalist"></datalist>
          </div>
          <p id="mhStatusHint" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Regla MH: MH + 3–6 dígitos + letra opcional</p>
        </div>

        
        <div className="lg:col-span-1">
          <label htmlFor="areaSelect" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Área planta *</label>
          <select id="areaSelect" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
            <option value="">Seleccionar área…</option>
          </select>
        </div>

        
        <div className="lg:col-span-2">
          <label htmlFor="equipoDescInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Descripción / tag operacional</label>
          <input id="equipoDescInput" type="text" placeholder="Ej. Correa Transportadora Alimentación Primaria" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>

        
        <div className="lg:col-span-1">
          <label htmlFor="omInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">N° OM SAP *</label>
          <input id="omInput" list="omDatalist" type="text" placeholder="Ej. 31725905" autoComplete="off" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          <datalist id="omDatalist"></datalist>
          <p id="omSapMatchBadge" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Vinculación automática con Control SAP</p>
        </div>

        
        <div className="lg:col-span-1">
          <label htmlFor="fechaInspeccionInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Fecha inspección *</label>
          <input id="fechaInspeccionInput" type="date" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="avisoSapInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">N° Aviso SAP (opcional)</label>
          <input id="avisoSapInput" type="text" placeholder="Ej. 11070657" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
        </div>
        <div>
          <label htmlFor="analistaInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Analista / Inspector</label>
          <input id="analistaInput" type="text" placeholder="Nombre del analista" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>
        <div>
          <label htmlFor="condicionOperacionalInput" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Condición operacional / carga</label>
          <input id="condicionOperacionalInput" type="text" placeholder="Ej. En servicio · 100% carga nominal" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>
      </div>

      <details id="firmaInspectorBox" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300"><i className="fa-solid fa-pen mr-1.5" aria-hidden="true"></i>Firma del inspector (opcional, solo va en el PDF)</summary>
        <div className="mt-2 space-y-2">
          <canvas id="firmaInspectorCanvas" className="w-full h-28 rounded-lg border border-dashed border-gray-300 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 touch-none" aria-label="Recuadro para firmar con el dedo o el mouse"></canvas>
          <p id="firmaInspectorAviso" className="text-xs text-gray-600 dark:text-gray-400">Firma con el dedo o el mouse. No se guarda en la base de datos.</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <input id="firmaInspectorRecordar" type="checkbox" className="rounded-sm border-gray-300 dark:border-gray-800" />
              <span>Recordar en este equipo</span>{' '}
            </label>
            <button id="firmaInspectorLimpiar" type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800">Borrar firma</button>
          </div>
        </div>
      </details>

      
      <div id="areaRulesBanner" className="hidden rounded-lg border border-sky-200 dark:border-sky-400/30 bg-sky-50/70 dark:bg-sky-400/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div id="areaRulesText" className="text-gray-700 dark:text-gray-300 flex flex-wrap items-center gap-2"></div>
        <button id="btnApplyAreaTemplate" type="button" data-roles="administrador,analista" className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-sky-100 text-sky-700 dark:text-sky-400 border border-sky-300 dark:border-sky-400/30 transition shrink-0" title="Agregar componentes y umbrales estándar configurados para esta área">
          <i className="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>Aplicar plantilla del área
        {' '}</button>
      </div>

      
      <div className="pt-3 border-t border-gray-200 dark:border-gray-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">
            <i className="fa-solid fa-bolt text-sky-700 dark:text-sky-400 mr-1" aria-hidden="true"></i>Activos registrados y estado en ciclo actual:
          {' '}</span>{' '}
          <div className="flex flex-wrap items-center gap-2">
            <select id="filterAssetsAreaSelect" aria-label="Filtrar activos por área real" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="ALL">Todas las áreas reales</option>
            </select>
            <select id="filterAssetsCycleSelect" aria-label="Filtrar activos por estado en el ciclo actual" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="ALL">Ciclo: todos</option>
              <option value="PENDIENTE_EN_CICLO">⏳ Pendiente en ciclo</option>
              <option value="MEDIDO_EN_CICLO">✓ Medido en ciclo</option>
              <option value="NO_MEDIDO">⊘ No Medido</option>
            </select>
          </div>
        </div>
        <div id="quickAssetsChips" className="flex flex-wrap items-center gap-1.5 max-h-40 overflow-y-auto pr-1">
          <span className="text-xs text-gray-600 dark:text-gray-400">Cargando activos_criticos…</span>{' '}
        </div>
      </div>

      
      <div id="newAssetBanner" className="hidden rounded-lg border border-amber-300 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-300">
          <i className="fa-solid fa-circle-info text-amber-700 dark:text-amber-400 mt-0.5 text-sm" aria-hidden="true"></i>{' '}
          <div>
            <p className="font-semibold">El equipo <span id="newAssetMhLabel" className="mono"></span> aún no está registrado en <code className="mono">activos_criticos</code>.</p>
            <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">Puedes crear su estructura desde cero agregando componentes o clonar un equipo gemelo existente.</p>
          </div>
        </div>
        <div className="flex items-center gap-2" data-roles="administrador,analista">
          <button id="btnBannerClone" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30 transition">
            <i className="fa-solid fa-clone mr-1" aria-hidden="true"></i>Clonar desde similar
          {' '}</button>
          <button id="btnBannerCreate" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition">
            <i className="fa-solid fa-plus mr-1" aria-hidden="true"></i>Crear activo en RTDB
          {' '}</button>
        </div>
      </div>
    </section>

    
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div id="kpiCardCriticidad" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-emerald-500">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Criticidad global MH</span>{' '}
          <i className="fa-solid fa-shield-heart text-emerald-700 dark:text-emerald-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiCriticidad" className="text-xl font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5 uppercase">SIN LECTURAS</div>
        <div id="kpiCriticidadSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Ingresa o importa mediciones</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-blue-600">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Cobertura de puntos</span>{' '}
          <i className="fa-solid fa-list-check text-blue-700 dark:text-blue-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiCobertura" className="mp-tabular text-2xl font-semibold text-blue-700 dark:text-blue-400 mt-1.5 mono">0 / 0</div>
        <div id="kpiCoberturaSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 medidos · 0 no medidos</div>
      </div>

      <div id="kpiCardAumentos" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-amber-500">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>Aumentos ≥ +15% / alza</span>{' '}
          <i className="fa-solid fa-arrow-trend-up text-amber-700 dark:text-amber-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiAumentos" className="mp-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400 mt-1.5 mono">0</div>
        <div id="kpiAumentosSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">0 pendientes de justificar</div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 border-l-4 border-l-indigo-500">
        <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>NUEVA LÍNEA BASE</span>{' '}
          <i className="fa-solid fa-wrench text-indigo-700 dark:text-indigo-400" aria-hidden="true"></i>{' '}
        </div>
        <div id="kpiLineaBase" className="mp-tabular text-2xl font-semibold text-indigo-700 dark:text-indigo-400 mt-1.5 mono">0</div>
        <div id="kpiLineaBaseSub" className="text-xs text-gray-600 dark:text-gray-400 mt-1">Componentes reemplazados</div>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden">
      <div className="px-4 py-3.5 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-table-cells text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>2. Componentes, mediciones y comparación histórica — <span id="tableMhTitle" className="mono text-blue-700 dark:text-blue-400">Sin equipo</span>{' '}
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs font-semibold">
            <span className="mp-chip mp-chip--ok"><span className="mp-dot mp-dot--ok"></span>NORMAL</span>{' '}
            <span className="mp-chip mp-chip--warn"><span className="mp-dot mp-dot--warn"></span>ALERTA</span>{' '}
            <span className="mp-chip mp-chip--crit"><span className="mp-dot mp-dot--crit"></span>CRÍTICO</span>{' '}
            <span className="mp-chip mp-chip--neutral"><i className="fa-solid fa-ban text-xs" aria-hidden="true"></i>NO MEDIDO (motivo obligatorio)</span>{' '}
            <span className="text-gray-600 dark:text-gray-400 font-medium">· Alza ≥ +15% o cambio de criticidad exige causa de aumento.</span>{' '}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-roles="administrador,analista">
          <button id="btnMarkAllNoMedido" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-800 transition flex items-center gap-1.5" title="Marcar todos los componentes como No Medido (ej. equipo detenido o sin acceso) con motivo obligatorio">
            <i className="fa-solid fa-ban text-gray-600 dark:text-gray-400" aria-hidden="true"></i>{' '}
            <span>Equipo no medido</span>{' '}
          </button>
          <button id="btnAddComponent" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition flex items-center gap-1.5 shadow-xs">
            <i className="fa-solid fa-plus" aria-hidden="true"></i>{' '}
            <span>Agregar componente</span>{' '}
          </button>
          <button id="btnSaveAssetMeta" type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition flex items-center gap-1.5" title="Guardar área, descripción y umbrales en activos_criticos/{MH}">
            <i className="fa-solid fa-floppy-disk text-blue-700 dark:text-blue-400" aria-hidden="true"></i>{' '}
            <span>Guardar estructura MH</span>{' '}
          </button>
        </div>
      </div>

      <div tabIndex={0} role="region" aria-label="Componentes, mediciones y comparación histórica" className="tr-desplazable overflow-x-auto">
        <table className="mp-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3 px-3 min-w-[210px]">Componente / línea base</th>
              <th className="py-3 px-3 text-center">Tipo</th>
              <th className="py-3 px-3 text-center">Umbrales (A / C)</th>
              <th className="py-3 px-3 text-center min-w-[165px]">Punto no medido</th>
              <th className="py-3 px-3 text-center min-w-[130px]">Lectura actual</th>
              <th className="py-3 px-3 text-center">Anterior / Var. %</th>
              <th className="py-3 px-3 text-center">Criticidad</th>
              <th className="py-3 px-3 text-right" data-roles="administrador,analista">Gestión</th>
            </tr>
          </thead>
          <tbody id="componentsTableBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
            <tr>
              <td colSpan={8} className="py-12 text-center text-gray-600 dark:text-gray-400">{' '}
                Selecciona o ingresa un código <strong className="mono">MH</strong> arriba para cargar sus componentes desde <code className="mono">activos_criticos</code>.
              {' '}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    
    <section className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
            <i className="fa-solid fa-file-signature text-emerald-700 dark:text-emerald-400 mr-1.5" aria-hidden="true"></i>3. Diagnóstico general y recomendaciones para SAP
          {' '}</h2>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">{' '}
            Este resumen se incluye al cierre del PDF oficial. Al emitir, la OM se marca automáticamente como <strong>Adjunto OK</strong> en <code className="mono">control-sap.html</code> si existe.
          {' '}</p>
        </div>
      </div>

      <textarea id="resumenEjecutivoInput" rows={3} placeholder="Ej. Equipo operando dentro de parámetros normales tras monitoreo de vibraciones y termografía. Se recomienda continuar con plan de monitoreo mensual..." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-3 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500"></textarea>

      <div id="validationAlertBox" className="hidden rounded-lg border border-rose-300 dark:border-rose-400/30 bg-rose-50 dark:bg-rose-400/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-300 space-y-1">
        <p className="font-semibold"><i className="fa-solid fa-triangle-exclamation mr-1.5" aria-hidden="true"></i>Completa los campos obligatorios antes de emitir el PDF:</p>
        <ul id="validationAlertList" className="list-disc pl-5 text-xs space-y-0.5"></ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-200 dark:border-gray-800">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
          <input id="autoSyncSapCheck" type="checkbox" className="rounded-sm border-gray-300 dark:border-gray-800 text-emerald-700 dark:text-emerald-400 focus:ring-emerald-500" />
          <span>Marcar automáticamente <strong>Adjunto OK</strong> en Control SAP (<code className="mono">moncon_control_sap_v1</code>) al emitir</span>{' '}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button id="btnPreviewPdfOnly" type="button" className="px-4 py-2.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 transition flex items-center gap-2">
            <i className="fa-regular fa-eye" aria-hidden="true"></i>{' '}
            <span>Solo Vista Previa PDF</span>{' '}
          </button>
          <button id="btnSaveReportOnly" type="button" data-roles="administrador,analista" className="px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition flex items-center gap-2" title="Guardar informe técnico y actualizar automáticamente el ciclo del área en ciclos.html">
            <i className="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i>{' '}
            <span>Guardar y actualizar ciclo</span>{' '}
          </button>
          <button id="btnSaveAndEmitPdf" type="button" data-roles="administrador,analista" className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-lg shadow-emerald-600/20 transition flex items-center gap-2">
            <i className="fa-regular fa-file-pdf" aria-hidden="true"></i>{' '}
            <span>Guardar informe y emitir PDF oficial OM</span>{' '}
          </button>
        </div>
      </div>
    </section>

    
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden lg:col-span-5 flex flex-col">
        <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-clock-rotate-left text-indigo-700 dark:text-indigo-400 mr-1.5" aria-hidden="true"></i>Bitácora de reemplazos (<span id="bitacoraMhTitle" className="mono">—</span>)
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Cambios de componentes registrados en <code className="mono">activos_criticos/{'{'}MH{'}'}/bitacora</code></p>
          </div>
          <span id="bitacoraCountBadge" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-400/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-400/30 mono">0</span>{' '}
        </div>
        <div id="bitacoraList" className="p-4 space-y-2.5 max-h-[380px] overflow-y-auto text-xs">
          <p className="text-gray-600 dark:text-gray-400 text-center py-8">Sin registros de cambio para este equipo.</p>
        </div>
      </div>

      
      <div className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] overflow-hidden lg:col-span-7 flex flex-col">
        <div className="px-4 py-3 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-50">
              <i className="fa-solid fa-folder-open text-blue-700 dark:text-blue-400 mr-1.5" aria-hidden="true"></i>Historial de informes técnicos OM (<code className="mono">historial_informes</code>)
            {' '}</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Base histórica usada para calcular variaciones % dentro de la línea base vigente</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select id="filterHistoryAreaSelect" aria-label="Filtrar historial por área" className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-2 py-1 text-xs font-semibold text-gray-700 dark:text-gray-300 focus:outline-hidden focus:border-blue-500">
              <option value="ALL">Todas las áreas</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
              <input id="filterHistoryByMhCheck" type="checkbox" defaultChecked className="rounded-sm border-gray-300 dark:border-gray-800 text-blue-700 dark:text-blue-400" />
              <span>Solo MH actual</span>{' '}
            </label>
            <span id="historyCountBadge" className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-400/10 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-400/30 mono">0</span>{' '}
            <button type="button" id="btnRecalcularTotalHistorial" data-roles="administrador" className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-gray-950 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800 hover:border-blue-500" title="Recalcular el total de informes que muestra el portal (lee historial_informes completo una vez)">
              <i className="fa-solid fa-calculator" aria-hidden="true"></i><span>Recalcular total</span>{' '}
            </button>
          </div>
        </div>
        <div tabIndex={0} role="region" aria-label="Historial de informes técnicos OM" className="tr-desplazable overflow-x-auto max-h-[380px]">
          <table className="mp-table mp-table--compact w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="py-2.5 px-3">Fecha</th>
                <th className="py-2.5 px-3">MH / Área</th>
                <th className="py-2.5 px-3">N° OM SAP</th>
                <th className="py-2.5 px-3 text-center">Criticidad</th>
                <th className="py-2.5 px-3 text-center">SAP Adj.</th>
                <th className="py-2.5 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody id="historyTableBody" className="divide-y divide-gray-200 dark:divide-gray-800 text-xs">
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-600 dark:text-gray-400">Cargando historial de informes…</td>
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

  
  <div id="cloneModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="cloneModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Equipos Gemelos · activos_criticos</p>
          <h2 id="cloneModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Clonar equipo similar</h2>
        </div>
        <button type="button" data-close-modal="cloneModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <form id="cloneForm" className="mt-4 space-y-4" autoComplete="off">
        <div>
          <label htmlFor="cloneSourceMh" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Equipo origen (MH existente) *</label>
          <select id="cloneSourceMh" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500">
            <option value="">Seleccionar MH a clonar…</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="cloneTargetMh" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Nuevo código MH destino *</label>
            <input id="cloneTargetMh" type="text" required placeholder="Ej. MH2402" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-blue-500" />
          </div>
          <div>
            <label htmlFor="cloneTargetArea" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Área planta *</label>
            <select id="cloneTargetArea" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="">Seleccionar área…</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="cloneTargetDesc" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Descripción nuevo equipo</label>
          <input id="cloneTargetDesc" type="text" placeholder="Ej. Correa Alimentadora Línea 2" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>

        <div className="rounded-lg bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 p-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2">Componentes y umbrales que se copiarán:</p>
          <div id="clonePreviewComponents" className="text-xs text-gray-700 dark:text-gray-300 space-y-1 max-h-40 overflow-y-auto">
            <span className="text-gray-600 dark:text-gray-400">Selecciona un equipo origen para previsualizar.</span>{' '}
          </div>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" data-close-modal="cloneModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg">
            <i className="fa-solid fa-clone mr-1.5" aria-hidden="true"></i>Clonar equipo en Firebase
          {' '}</button>
        </div>
      </form>
    </div>
  </div>

  
  <div id="componentModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="componentModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-lg p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700 dark:text-blue-400">Estructura del activo</p>
          <h2 id="componentModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Agregar componente</h2>
        </div>
        <button type="button" data-close-modal="componentModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <form id="componentForm" className="mt-4 space-y-4" autoComplete="off">
        <input type="hidden" id="compEditIndex" defaultValue="-1" />

        <div>
          <label htmlFor="compNombre" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Nombre del componente / punto *</label>
          <input id="compNombre" type="text" required placeholder="Ej. Motor Principal Lado Acople / Reductor / Polea Motriz" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="compTipo" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Técnica / tipo *</label>
            <select id="compTipo" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-blue-500">
              <option value="vibracion">Vibración (mm/s RMS)</option>
              <option value="termografia">Termografía (°C)</option>
              <option value="ultrasonido">Ultrasonido (dB)</option>
              <option value="aceite">Lubricación / Aceite</option>
              <option value="inspeccion">Inspección Mecánica</option>
            </select>
          </div>
          <div>
            <label htmlFor="compUnidad" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Unidad de medición *</label>
            <input id="compUnidad" type="text" required defaultValue="mm/s" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-blue-500" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="compUmbralAlerta" className="block text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">Umbral alerta (ámbar) *</label>
            <input id="compUmbralAlerta" type="number" step="0.1" required defaultValue="4.5" className="w-full bg-white dark:bg-gray-950 border border-amber-300 dark:border-amber-400/30 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-amber-500" />
          </div>
          <div>
            <label htmlFor="compUmbralCritico" className="block text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400 mb-1">Umbral crítico (rojo) *</label>
            <input id="compUmbralCritico" type="number" step="0.1" required defaultValue="7.1" className="w-full bg-white dark:bg-gray-950 border border-rose-300 dark:border-rose-400/30 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-rose-500" />
          </div>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" data-close-modal="componentModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg">
            <i className="fa-solid fa-check mr-1.5" aria-hidden="true"></i>Guardar componente
          {' '}</button>
        </div>
      </form>
    </div>
  </div>

  
  <div id="replacementModal" className="hidden fixed inset-0 z-50 bg-gray-900 dark:bg-blue-600 backdrop-blur-[2px] flex items-center justify-center p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="replacementModalTitle" className="rounded-lg border border-gray-200 bg-white shadow-xs dark:border-gray-900 dark:bg-[#090E1A] w-full max-w-lg p-6 shadow-2xl">
      <div className="flex items-center justify-between pb-3.5 border-b border-gray-200 dark:border-gray-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-700 dark:text-indigo-400">Trazabilidad · nueva línea base</p>
          <h2 id="replacementModalTitle" className="text-base font-semibold text-gray-900 dark:text-gray-50 mt-0.5">Registrar cambio de componente</h2>
        </div>
        <button type="button" data-close-modal="replacementModal" className="w-8 h-8 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center transition" aria-label="Cerrar">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>{' '}
        </button>
      </div>

      <form id="replacementForm" className="mt-4 space-y-4" autoComplete="off">
        <input type="hidden" id="repCompIndex" />

        <div className="rounded-lg bg-indigo-50 dark:bg-indigo-400/10 border border-indigo-200 dark:border-indigo-400/30 p-3 text-xs text-indigo-900 dark:text-indigo-300">
          <p className="font-semibold"><i className="fa-solid fa-wrench mr-1.5" aria-hidden="true"></i>Componente: <span id="repCompNameLabel" className="underline"></span></p>
          <p className="text-xs text-indigo-700 dark:text-indigo-400 mt-1">{' '}
            Este registro quedará en <code className="mono">activos_criticos/{'{'}MH{'}'}/bitacora</code> y establecerá una <strong>Nueva Línea Base</strong> desde la fecha de reemplazo para todas las comparaciones históricas posteriores.
          {' '}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="repFecha" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Fecha de reemplazo *</label>
            <input id="repFecha" type="date" required className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 mono focus:outline-hidden focus:border-indigo-500" />
          </div>
          <div>
            <label htmlFor="repOm" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">N° OM de Cambio *</label>
            <input id="repOm" type="text" required placeholder="Ej. 31725999" className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2 text-xs font-semibold text-gray-900 dark:text-gray-50 uppercase mono focus:outline-hidden focus:border-indigo-500" />
          </div>
        </div>

        <div>
          <label htmlFor="repMotivo" className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1">Motivo técnico del reemplazo *</label>
          <textarea id="repMotivo" rows={3} required placeholder="Ej. Cambio de motor principal por daño severo en rodamiento lado acople detectado en monitoreo predictivo." className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-lg p-3 text-xs text-gray-900 dark:text-gray-50 focus:outline-hidden focus:border-indigo-500"></textarea>
        </div>

        <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" data-close-modal="replacementModal" className="px-4 py-2 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition">Cancelar</button>
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition shadow-lg shadow-indigo-600/20">
            <i className="fa-solid fa-flag-checkered mr-1.5" aria-hidden="true"></i>Registrar cambio y nueva línea base
          {' '}</button>
        </div>
      </form>
    </div>
  </div>

  

    </>
  );
}
