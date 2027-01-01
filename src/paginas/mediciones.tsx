// ============================================================================
// Mediciones por TAG (mediciones-tag.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/mediciones-tag.js (sin cambios) sigue leyendo, calculando
// (ISO, CF+, Δ), guardando y pintando las tablas de puntos y el gráfico de
// tendencia (Chart.js, que además se usa en el PDF) en los mismos id.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, PanchItA, TituloTarjeta, campo, campoSelect, etiqueta, etiquetaChica } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';

const chico = cx(campo, 'py-1.5 text-xs sm:text-xs');
const chicoSelect = cx(campoSelect, 'py-1.5 text-xs sm:text-xs');

function Mediciones() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 pt-3 lg:px-8">
        <a href="./index.html" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
          <Ico n="fa-arrow-left" /> Volver al portal principal
        </a>
        <div id="syncStatusBadge" className="tr-sync flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
          <Ico n="fa-circle-check" className="text-emerald-600" /> Sincronizado con Firebase
        </div>
      </div>

      <Cabecera
        titulo="Mediciones por TAG"
        subtitulo="Vibraciones y temperatura · L/A = lado derecho · L/B = lado izquierdo · Avisos SAP: A1 (insatisfactorio/alerta) y A2 (inaceptable/detención)"
        insignias={<span id="plantaBadge" className="inline-flex items-center gap-x-1 whitespace-nowrap rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-900 ring-1 ring-inset ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-400 dark:ring-gray-400/20">Mina Los Colorados</span>}
        acciones={<>
          <label data-roles="administrador,analista" className="moncon-oculto-importar inline-flex cursor-pointer items-center gap-2 rounded-md border border-transparent bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700">
            <Ico n="fa-file-excel" /><span>Cargar Excel / CSV</span>
            <input id="mtImportCsv" type="file" accept=".xlsx,.xls,.xlsm,.csv,text/csv" multiple className="hidden" />
          </label>
          <Button id="mtBtnNewFromPrev" data-roles="administrador,analista" type="button" variant="secondary"><Ico n="fa-plus" className="mr-2" /><span>Nueva medición</span></Button>
          <Button id="mtBtnEdit" data-roles="administrador,analista" type="button" variant="secondary"><Ico n="fa-pen-to-square" className="mr-2" /><span>Editar</span></Button>
          <Button id="mtBtnSave" data-roles="administrador,analista" type="button" variant="primary"><Ico n="fa-floppy-disk" className="mr-2" /><span>Guardar</span></Button>
          <Button id="mtBtnArchivos" type="button" variant="secondary" title="Ver los Excel subidos y equipos cargados; eliminar o restaurar (administrador)"><Ico n="fa-folder-open" className="mr-2" /><span>Archivos subidos</span></Button>
          <Button id="mtBtnPdf" type="button" variant="secondary"><Ico n="fa-file-pdf" regular className="mr-2" /><span>PDF</span></Button>
        </>}
      />

      <main id="trMain" className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 lg:px-8">
        <div id="mtLoadingBar" className="hidden flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          <Ico n="fa-spinner fa-spin" className="text-blue-600 dark:text-blue-400" />
          <span id="mtLoadingText">Leyendo archivo Excel y procesando mediciones...</span>
        </div>

        <div id="mtEmergenteBanner" className="space-y-2"></div>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12" aria-label="Equipo y datos de la medición">
          <Card className="space-y-4 p-5 lg:col-span-4">
            <div className="relative">
              <label htmlFor="mtEquipoInput" className={etiqueta}>Equipo / TAG (MH)</label>
              <input id="mtEquipoInput" type="text" autoComplete="off" placeholder="Ej: MH2705 o escribe 27..." className={cx(campo, 'mt-2 font-semibold uppercase mono mp-tabular')} />
              <div id="mtEquipoSuggest" className="tr-sugerencias absolute left-0 right-0 top-full z-30 mt-1 hidden max-h-56 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg dark:border-gray-800 dark:bg-gray-950 divide-y divide-gray-100 dark:divide-gray-800"></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mtGrupoIso" className={etiqueta}>Grupo ISO</label>
                <select id="mtGrupoIso" className={cx(campoSelect, 'mt-2')} defaultValue="G2">
                  <option value="G2">Grupo II Rígido</option>
                  <option value="G1">Grupo I Rígido</option>
                </select>
              </div>
              <div>
                <label htmlFor="mtArea" className={etiqueta}>Área</label>
                <select id="mtArea" className={cx(campoSelect, 'mt-2')}></select>
              </div>
            </div>
            <div>
              <label htmlFor="mtHistorySelect" className={etiqueta}>Mediciones históricas del equipo</label>
              <select id="mtHistorySelect" className={cx(campoSelect, 'mt-2')}></select>
            </div>
            <details className="tr-legado rounded-md border border-gray-200 bg-gray-50 p-3 text-xs dark:border-gray-800 dark:bg-gray-900/50">
              <summary className="cursor-pointer select-none font-medium text-blue-600 dark:text-blue-400"><Ico n="fa-table" className="mr-1.5" />Ver tabla de severidad (grupo I / II · A1 / A2)</summary>
              <div id="mtSeverityRef" className="mt-2 space-y-1.5 text-gray-600 dark:text-gray-400"></div>
            </details>
            <div id="mtEquiposCargadosWrap" className="hidden space-y-1.5 border-t border-gray-200 pt-3 dark:border-gray-800">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                <span>Equipos con mediciones</span>
                <span id="mtEquiposCargadosCount" className="mono font-medium">0</span>
              </div>
              <div id="mtEquiposCargados" className="flex max-h-28 flex-wrap gap-1 overflow-y-auto"></div>
            </div>
          </Card>

          <Card className="space-y-4 p-5 lg:col-span-8">
            <div id="mtVerdictBanner" className="tr-veredicto flex flex-wrap items-center justify-between gap-3 rounded-md border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
              <div className="min-w-0">
                <div className="text-xs font-medium text-gray-600 dark:text-gray-400">Evaluación automática</div>
                <div id="mtVerdictTitle" className="mt-0.5 text-base font-semibold text-gray-900 dark:text-gray-50">Selecciona o ingresa un equipo MH</div>
                <p id="mtVerdictSub" className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Los umbrales ISO, CF+, temperatura y tendencia se evalúan en tiempo real.</p>
              </div>
              <span id="mtVerdictBadge" className="mp-chip mp-chip--neutral">SIN DATOS</span>
            </div>
            {/* «Fuera de su grupo»: aviso informativo que arma js/grupo-mediana-ui.js (no cambia el veredicto) */}
            <div id="mtGrupoAviso" role="status" aria-live="polite" className="hidden"></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><label htmlFor="mtFecha" className={etiquetaChica}>Fecha medición</label><input id="mtFecha" type="date" className={cx(chico, 'mt-1.5')} /></div>
              <div><label htmlFor="mtPrograma" className={etiquetaChica}>N° programa (PMS)</label><input id="mtPrograma" type="text" placeholder="Ej: 50" className={cx(chico, 'mt-1.5')} /></div>
              <div><label htmlFor="mtOm" className={etiquetaChica}>Orden mant. (OM)</label><input id="mtOm" type="text" placeholder="Ej: 31737680" className={cx(chico, 'mt-1.5')} /></div>
              <div><label htmlFor="mtInstrumento" className={etiquetaChica}>Instrumento</label><input id="mtInstrumento" type="text" defaultValue="Fluke 805 FC / HIKMICRO G31" className={cx(chico, 'mt-1.5')} /></div>
              <div className="col-span-2"><label htmlFor="mtMedidoPor" className={etiquetaChica}>Medido por</label><input id="mtMedidoPor" type="text" placeholder="Técnico(s) en terreno" className={cx(chico, 'mt-1.5')} /></div>
              <div className="col-span-2">
                <label htmlFor="mtEvento" className={etiquetaChica}>Evento / intervención (opcional)</label>
                <input id="mtEvento" type="text" placeholder="Ej: Post cambio conjunto motriz, post lubricación..." className={cx(chico, 'mt-1.5')} />
                <label className="mt-2 inline-flex cursor-pointer select-none items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                  <input id="mtBaselineCheck" type="checkbox" className="tr-check" />
                  <span>Marcar como nueva línea base (reinicia comparación Δ vs. anterior)</span>
                </label>
              </div>
            </div>
          </Card>
        </section>

        {/* Barra de modo edición: permite corregir errores de tipeo y cancelar sin guardar */}
        <div id="mtEditBar" className="hidden flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-300 bg-blue-50 px-4 py-3 text-xs text-blue-950 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-100">
          <div className="flex items-center gap-2 font-medium">
            <Ico n="fa-pen-to-square" className="text-blue-700 dark:text-blue-400" />
            <span id="mtEditBarText">Modo edición activo — corrige cualquier valor o dato con error de tipeo y presiona Guardar cambios.</span>
          </div>
          <div className="flex items-center gap-2">
            <Button id="mtBtnEditCancel" type="button" variant="secondary">Cancelar</Button>
            <Button id="mtBtnEditSave" type="button" variant="primary"><Ico n="fa-floppy-disk" className="mr-1.5" />Guardar cambios</Button>
          </div>
        </div>

        {/* Tablas de puntos: las arma js/mediciones-tag.js (mismo diseño que el Excel) */}
        <div id="mtSectionsContainer" className="tr-legado space-y-5"></div>

        {/* Tendencia: lienzo de Chart.js que dibuja y exporta al PDF js/mediciones-tag.js */}
        <Card className="space-y-4 p-5">
          <TituloTarjeta
            icono="fa-chart-line"
            titulo="Tendencia histórica por punto"
            descripcion="Elige un punto y una métrica para ver su evolución con las líneas de límite ISO (A1 / A2)."
            derecha={
              <div className="flex flex-wrap items-center gap-2">
                <select id="mtChartPoint" aria-label="Punto de medición" className={cx(chicoSelect, 'w-auto max-w-full')}></select>
                <select id="mtChartMetric" aria-label="Métrica del gráfico" className={cx(chicoSelect, 'w-auto max-w-full')} defaultValue="vib">
                  <option value="vib">Vibración (mm/s RMS)</option>
                  <option value="temp">Temperatura (°C)</option>
                  <option value="cf">CF+ (Cojinetes)</option>
                </select>
                <select id="mtChartRange" aria-label="Rango del gráfico" className={cx(chicoSelect, 'w-auto max-w-full')} defaultValue="10">
                  <option value="10">Últimas 10 mediciones</option>
                  <option value="20">Últimas 20 mediciones</option>
                  <option value="50">Últimas 50 mediciones</option>
                  <option value="0">Todas las del rango</option>
                </select>
                <div className="mp-rango flex max-w-full flex-wrap items-center gap-1.5 rounded-md border border-gray-200 px-2 py-1 dark:border-gray-800">
                  <label htmlFor="mtChartFrom" className="text-[11px] font-medium text-gray-600 dark:text-gray-400">Desde</label>
                  <input id="mtChartFrom" type="date" className={cx(campo, 'w-auto px-1.5 py-0.5 text-[11px] sm:text-[11px]')} />
                  <label htmlFor="mtChartTo" className="text-[11px] font-medium text-gray-600 dark:text-gray-400">Hasta</label>
                  <input id="mtChartTo" type="date" className={cx(campo, 'w-auto px-1.5 py-0.5 text-[11px] sm:text-[11px]')} />
                  <button id="mtChartClearRange" type="button" title="Limpiar rango" className="px-1 text-[11px] font-medium text-gray-700 hover:underline dark:text-gray-300">Limpiar</button>
                </div>
              </div>
            }
          />
          <div className="relative h-72 w-full">
            <canvas id="mtTrendChart"></canvas>
            <div id="mtChartEmptyNote" className="pointer-events-none absolute inset-0 hidden items-center justify-center rounded-md bg-gray-50/80 px-4 text-center text-xs font-medium text-gray-600 dark:bg-gray-900/70 dark:text-gray-400"></div>
          </div>
        </Card>

        <div id="mtIntervencionesWrap"></div>

        <Card className="space-y-4 p-5">
          <TituloTarjeta
            icono="fa-stethoscope"
            titulo="Análisis técnico y recomendación"
            descripcion="Apoyo diagnóstico de Pancha (especialista en vibraciones) con base en las mediciones del equipo activo."
            derecha={<Button id="mtPanchaBtn" type="button" variant="secondary"><Ico n="fa-wand-magic-sparkles" className="mr-2" /><span>Analizar con <PanchItA /></span></Button>}
          />
          <div id="mtPanchaStatus" className="hidden text-xs font-semibold text-[var(--status-warn)]"></div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="mtDiagAnalysis" className={etiquetaChica}>Análisis técnico</label>
              <textarea id="mtDiagAnalysis" rows={4} placeholder="Presiona 'Analizar con Pancha' para generar causas probables y puntos a verificar..." className={cx(campo, 'mt-1.5 text-xs leading-relaxed sm:text-xs')}></textarea>
            </div>
            <div>
              <label htmlFor="mtDiagRecommendation" className={etiquetaChica}>Recomendación</label>
              <textarea id="mtDiagRecommendation" rows={4} placeholder="Acciones sugeridas de mantenimiento / monitoreo..." className={cx(campo, 'mt-1.5 text-xs leading-relaxed sm:text-xs')}></textarea>
            </div>
          </div>
        </Card>
      </main>

      {/* Observación completa: js/mediciones-tag.js alterna la clase hidden */}
      <div id="mtObsModal" className="fixed inset-0 z-50 flex hidden items-center justify-center bg-gray-950/60 p-4 backdrop-blur-xs">
        <div role="dialog" aria-modal="true" aria-labelledby="mtObsModalTitulo" className="w-full max-w-lg space-y-3 rounded-lg border border-gray-200 bg-white p-5 shadow-lg dark:border-gray-800 dark:bg-gray-950">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 id="mtObsModalTitulo" className="text-sm font-semibold text-gray-900 dark:text-gray-50"><Ico n="fa-comment-dots" className="mr-1.5 text-gray-500" />Observación completa</h3>
              <p id="mtObsModalSub" className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">—</p>
            </div>
            <button id="mtObsModalClose" type="button" aria-label="Cerrar" className="rounded-md p-1 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50"><Ico n="fa-xmark" /></button>
          </div>
          <textarea id="mtObsModalText" rows={6} aria-label="Observación técnica completa" placeholder="Escribe la observación técnica completa (aparecerá íntegra en el PDF)..." className={cx(campo, 'text-xs leading-relaxed sm:text-xs')}></textarea>
          <div className="flex items-center justify-end gap-2">
            <Button id="mtObsModalCancel" type="button" variant="secondary">Cancelar</Button>
            <Button id="mtObsModalSave" type="button" variant="primary">Aplicar</Button>
          </div>
        </div>
      </div>
    </>
  );
}

montarPagina(<Mediciones />);
