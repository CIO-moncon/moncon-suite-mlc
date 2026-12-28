// ============================================================================
// Diagnóstico espectral (espectros-ia.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación. js/espectros-ia.js, js/diagnostico-espectral-ui.js y
// js/forma-onda-ui.js (sin cambios) siguen leyendo, calculando (Worker de forma
// de onda) y pintando en los mismos id. La forma de onda, el espectro, la
// envolvente, el espectrograma y el kurtograma se quedan en sus <canvas>
// (decenas de miles de puntos: Recharts no sirve para eso), envueltos aquí en
// <LienzoSenal>, que solo fija el marco y el rótulo.
// ============================================================================
import type { ReactNode } from 'react';
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, PanchItA, TituloTarjeta, campo, campoSelect, etiquetaChica } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';

const ctl = cx(campo, 'mt-1.5 py-1.5 text-xs sm:text-xs');
const sel = cx(campoSelect, 'mt-1.5 py-1.5 text-xs sm:text-xs');
const archivo = 'tr-archivo mt-1.5 block w-full text-xs text-gray-700 dark:text-gray-300';
const insignia = 'inline-flex items-center gap-x-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-900 ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-400 dark:ring-gray-400/20';

function Campo({ id, rotulo, children, className }: { id: string; rotulo: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={etiquetaChica}>{rotulo}</label>
      {children}
    </div>
  );
}

/** Marco Tremor para los lienzos de js/forma-onda-ui.js (el dibujo sigue en el canvas). */
function LienzoSenal({ id, rotulo, aria, ancho = false }: { id: string; rotulo: string; aria: string; ancho?: boolean }) {
  return (
    <figure className={cx('rounded-md border border-gray-200 p-3 dark:border-gray-800', ancho && 'lg:col-span-2')}>
      <figcaption className="mb-2 text-xs font-medium text-gray-600 dark:text-gray-400">{rotulo}</figcaption>
      <canvas id={id} className="h-48 w-full" role="img" aria-label={aria}></canvas>
    </figure>
  );
}

function Espectros() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pt-3 lg:px-8">
        <a href="./index.html" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
          <Ico n="fa-arrow-left" /> Volver al portal principal
        </a>
        <div className="flex flex-wrap items-center gap-3">
          <div id="apiKeyStatusBadge" className="hidden"></div>
          <div id="syncStatusBadge" className="tr-sync flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
            <Ico n="fa-circle-notch fa-spin" /><span>Conectando con Firebase…</span>
          </div>
        </div>
      </div>

      <Cabecera
        titulo="Diagnóstico espectral · FFT y vibraciones"
        subtitulo="CPF Ingeniería Ltda · Espectros FFT y formas de onda (Dynamox, SKF, Fluke) bajo norma ISO 20816"
        insignias={<>
          <span id="plantaBadge" className={insignia}>Mina Los Colorados</span>
          <span className={insignia}><Ico n="fa-robot" className="mr-1" /><span><PanchItA /> · Visión espectral</span></span>
        </>}
        acciones={
          <Button id="btnExportPdfTop" type="button" disabled variant="secondary" title="Exportar Ficha Espectral PDF corporativa">
            <Ico n="fa-file-pdf" regular className="mr-2" /><span>Exportar ficha PDF</span>
          </Button>
        }
      />

      <main id="trMain" className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 lg:px-8">
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12" aria-label="Pantallazo y contexto del equipo">
          {/* 1. Pantallazo */}
          <Card className="flex flex-col space-y-4 p-5 lg:col-span-7">
            <TituloTarjeta
              icono="fa-wave-square"
              titulo="1. Pantallazo de espectro FFT / forma de onda"
              descripcion={<>Pega con <kbd className="rounded-sm border border-gray-300 bg-gray-50 px-1.5 py-0.5 text-[10px] font-semibold mono dark:border-gray-700 dark:bg-gray-900">Ctrl + V</kbd>, arrastra una captura o sube desde archivo o cámara.</>}
              derecha={<>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-900 shadow-xs transition hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900/60">
                  <Ico n="fa-upload" /><span>Subir imagen</span>
                  <input id="spectrumFileInput" type="file" accept="image/*" className="hidden" />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-900 shadow-xs transition hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900/60" title="Capturar desde cámara del dispositivo">
                  <Ico n="fa-camera" /><span>Cámara</span>
                  <input id="spectrumCameraInput" type="file" accept="image/*" capture="environment" className="hidden" />
                </label>
                <button id="btnClearImage" type="button" className="hidden rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" title="Quitar imagen actual" aria-label="Quitar imagen actual">
                  <Ico n="fa-trash-can" />
                </button>
              </>}
            />
            <div id="dropZone" tabIndex={0} className="drop-zone tr-drop relative flex min-h-[300px] flex-1 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg p-6 text-center">
              <div id="dropPlaceholder" className="max-w-md space-y-3">
                <span className="mx-auto flex size-12 items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-xl text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300"><Ico n="fa-paste" /></span>
                <div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-gray-50">Pega tu pantallazo con <span className="mono">Ctrl + V</span> o arrástralo aquí</p>
                  <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">Capturas de <strong>Dynamox web/App</strong>, <strong>SKF @ptitude</strong>, <strong>Fluke</strong> o cualquier analizador FFT (PNG, JPG, WEBP).</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {['Espectro FFT (Hz / CPM)', 'Envolvente (gE)', 'Forma de onda (ms)'].map((t) => <span key={t} className={insignia}>{t}</span>)}
                </div>
              </div>
              <div id="previewContainer" className="hidden flex h-full w-full flex-col items-center gap-2">
                <img id="spectrumPreviewImg" alt="Vista previa del espectro FFT" className="max-h-[380px] w-auto rounded-md border border-gray-200 object-contain shadow-xs dark:border-gray-800" />
                <div className="flex w-full flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-gray-600 dark:text-gray-400">
                  <span id="imageMetaInfo" className="mono font-medium">—</span>
                  <button id="btnZoomImage" type="button" className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"><Ico n="fa-magnifying-glass-plus" /> Ver en pantalla completa</button>
                </div>
              </div>
            </div>
          </Card>

          {/* 2. Contexto */}
          <Card className="flex flex-col justify-between space-y-4 p-5 lg:col-span-5">
            <div className="space-y-4">
              <TituloTarjeta
                icono="fa-gears"
                titulo="2. Contexto técnico del equipo"
                descripcion="RPM, eje y componente para calcular armónicos exactos (activos_criticos)."
                derecha={<span id="assetsCountBadge" className={cx(insignia, 'mono')}>0 MH</span>}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Campo id="mhInput" rotulo="Código equipo (MH) *">
                  <input id="mhInput" list="mhDatalist" type="text" placeholder="Ej. MH2401" autoComplete="off" className={cx(ctl, 'font-semibold uppercase mono')} />
                  <datalist id="mhDatalist"></datalist>
                </Campo>
                <Campo id="colectorSelect" rotulo="Equipo / plataforma">
                  <select id="colectorSelect" className={sel} defaultValue="Dynamox">
                    <option value="Dynamox">Dynamox (DynaLogger)</option>
                    <option value="SKF">SKF (@ptitude / Microlog)</option>
                    <option value="Fluke">Fluke (810 / vibraciones)</option>
                    <option value="Otro analizador FFT">Otro analizador FFT</option>
                  </select>
                </Campo>
              </div>
              <div id="assetInfoBox" className="hidden flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] text-gray-700 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-300">
                <div>
                  <span id="assetAreaTag" className="font-semibold mono text-gray-900 dark:text-gray-50">—</span>
                  <span className="mx-1 text-gray-400">·</span>
                  <span id="assetDescTag" className="font-medium">—</span>
                </div>
                <span id="assetCritTag" className="mp-chip mp-chip--ok text-[10px]">NORMAL</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Campo id="componenteInput" rotulo="Componente *">
                  <input id="componenteInput" list="componentesDatalist" type="text" placeholder="Ej. Motor Lado Acople" className={ctl} />
                  <datalist id="componentesDatalist">
                    {['Motor Principal Lado Acople', 'Motor Principal Lado Libre', 'Reductor Eje Entrada', 'Reductor Eje Salida', 'Polea Motriz', 'Polea de Cola', 'Descanso / Rodamiento', 'Excitatriz / Harnero', 'Chancador / Eje Piñón'].map((v) => <option key={v} value={v}></option>)}
                  </datalist>
                </Campo>
                <Campo id="direccionSelect" rotulo="Dirección de medición *">
                  <select id="direccionSelect" className={sel} defaultValue="Horizontal">
                    <option value="Horizontal">Horizontal (H)</option>
                    <option value="Vertical">Vertical (V)</option>
                    <option value="Axial">Axial (A)</option>
                    <option value="Triaxial (H / V / A)">Triaxial (H / V / A)</option>
                    <option value="Envolvente / Aceleración">Envolvente / aceleración</option>
                  </select>
                </Campo>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="rpmInput" className={etiquetaChica}>RPM nominales *</label>
                  <span id="freq1xBadge" className="text-[11px] font-medium mono text-gray-700 dark:text-gray-300">1X = 24.67 Hz</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <input id="rpmInput" type="number" min={1} max={30000} step={1} defaultValue={1480} className={cx(campo, 'w-32 py-1.5 text-xs font-semibold mono mp-tabular sm:text-xs')} />
                  <div className="flex flex-wrap gap-1.5">
                    {['980', '1480', '1780', '2960'].map((r) => (
                      <button key={r} type="button" data-rpm-preset={r} className="rounded-md bg-gray-100 px-2 py-1 text-[11px] font-medium mono text-gray-700 transition hover:bg-gray-200 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800">{r}</button>
                    ))}
                  </div>
                </div>
              </div>
              <Campo id="notasAnalistaInput" rotulo="Observaciones adicionales (opcional)">
                <textarea id="notasAnalistaInput" rows={2} placeholder="Ej. Ruido metálico audible, temperatura en descanso 68°C, reciente cambio de acople..." className={ctl}></textarea>
              </Campo>
            </div>
            <div className="space-y-2 border-t border-gray-200 pt-4 dark:border-gray-800">
              <Button id="btnAnalyzeSpectrum" type="button" variant="primary" className="w-full">
                <Ico n="fa-brain" className="mr-2" /><span id="btnAnalyzeLabel">Analizar espectro con <PanchItA /></span>
              </Button>
              <p id="panchaSpectrumStatus" className="hidden"></p>
              <p className="text-center text-[11px] text-gray-600 dark:text-gray-400">
                Evalúa armónicos <span className="mono">1X/2X/3X</span>, rodamientos (<span className="mono">BPFO/BPFI/BSF/FTF</span>), <span className="mono">GMF</span>, soltura, desbalanceo, desalineamiento y fallas eléctricas bajo ISO 20816.
              </p>
            </div>
          </Card>
        </section>

        {/* Diagnóstico numérico: js/diagnostico-espectral-ui.js */}
        <Card id="dxSection" className="tr-legado space-y-4 p-5" aria-labelledby="dxTitulo">
          <TituloTarjeta id="dxTitulo" icono="fa-wave-square" titulo="Diagnóstico numérico (espectro CSV)" derecha={<span className="text-[11px] text-gray-600 dark:text-gray-400">Sin IA externa · usa MH, RPM y dirección del formulario</span>} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo id="dxArchivoInput" rotulo="Archivo del espectro"><input id="dxArchivoInput" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className={archivo} /></Campo>
            <Campo id="dxUnidadSelect" rotulo="Frecuencia en"><select id="dxUnidadSelect" className={sel}><option value="">Automático</option><option value="hz">Hz</option><option value="cpm">CPM</option></select></Campo>
            <Campo id="dxTipoSelect" rotulo="Tipo de espectro"><select id="dxTipoSelect" className={sel}><option value="aceleracion">Aceleración en g (Dynamox)</option><option value="envolvente">Envolvente</option><option value="velocidad">Velocidad en mm/s</option></select></Campo>
            <Campo id="dxBandaInput" rotulo="Ancho banda envolvente (Hz)"><input id="dxBandaInput" type="number" min={0} step={1} placeholder="Opcional" className={cx(ctl, 'mono')} /></Campo>
          </div>
          <p id="dxArchivoInfo" className="text-[11px] mono text-gray-600 dark:text-gray-400" aria-live="polite"></p>
          <div className="flex flex-wrap items-end gap-3">
            <Campo id="dxEjeSelect" rotulo="Eje"><select id="dxEjeSelect" className={cx(sel, 'w-36')}><option value="1">Columna 2</option></select></Campo>
            <Campo id="dxRodInput" rotulo="Rodamiento">
              <input id="dxRodInput" list="dxRodDatalist" type="text" placeholder="Ej. 6316" autoComplete="off" className={cx(ctl, 'w-40 font-semibold uppercase mono')} />
              <datalist id="dxRodDatalist"></datalist>
            </Campo>
            <Button id="btnDiagnosticoNumerico" type="button" variant="primary"><Ico n="fa-calculator" className="mr-2" /> Diagnosticar</Button>
            <p id="dxRodNota" className="text-[11px] text-gray-600 dark:text-gray-400"></p>
          </div>
          <div id="dxResultado" className="hidden space-y-2 border-t border-gray-200 pt-3 dark:border-gray-800" aria-live="polite"></div>
        </Card>

        {/* Forma de onda: js/forma-onda-ui.js (Worker) — la señal queda solo en este equipo */}
        <Card id="foSection" className="tr-legado space-y-4 p-5" aria-labelledby="foTitulo">
          <TituloTarjeta id="foTitulo" icono="fa-wave-square" titulo="Forma de onda (UFF, CSV, WAV)" derecha={<span className="text-[11px] text-gray-600 dark:text-gray-400">La señal queda solo en este equipo · sin IA externa</span>} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo id="foArchivoInput" rotulo="Archivo de forma de onda"><input id="foArchivoInput" type="file" accept=".uff,.unv,.csv,.txt,.tsv,.wav,text/csv,text/plain,audio/wav" className={archivo} /></Campo>
            <Campo id="foFsInput" rotulo="Muestreo (Hz) si trae solo valores"><input id="foFsInput" type="number" min={0} step={1} placeholder="Ej. 25600" className={cx(ctl, 'mono')} /></Campo>
            <Campo id="foCanalSelect" rotulo="Canal"><select id="foCanalSelect" className={sel}><option value="">Sin señal</option></select></Campo>
            <Campo id="foEscalaInput" rotulo="Factor de escala"><input id="foEscalaInput" type="number" step="any" defaultValue={1} className={cx(ctl, 'mono')} /></Campo>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo id="foSintTipoSelect" rotulo="Señal de prueba (sin sensor)"><select id="foSintTipoSelect" className={sel}></select></Campo>
            <div className="flex items-end"><Button id="foSintBtn" type="button" variant="secondary" className="w-full"><Ico n="fa-flask" className="mr-2" /> Generar y analizar</Button></div>
            <Campo id="foGuardadasSelect" rotulo="Guardadas en este equipo"><select id="foGuardadasSelect" className={sel}><option value="">Sin señales guardadas</option></select></Campo>
            <div className="flex items-end gap-2">
              <Button id="foGuardarBtn" type="button" disabled variant="secondary" className="flex-1"><Ico n="fa-floppy-disk" className="mr-2" /> Guardar</Button>
              <Button id="foBorrarBtn" type="button" disabled variant="secondary" className="flex-1 text-red-700 dark:text-red-400"><Ico n="fa-trash" className="mr-2" /> Borrar</Button>
            </div>
          </div>
          <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-6">
            <Campo id="foBandaModo" rotulo="Banda envolvente"><select id="foBandaModo" className={sel}><option value="auto">Kurtograma</option><option value="manual">Manual</option></select></Campo>
            <Campo id="foF1Input" rotulo="f1 (Hz)"><input id="foF1Input" type="number" min={0} step={1} disabled className={cx(ctl, 'mono')} /></Campo>
            <Campo id="foF2Input" rotulo="f2 (Hz)"><input id="foF2Input" type="number" min={0} step={1} disabled className={cx(ctl, 'mono')} /></Campo>
            <Campo id="foDientesInput" rotulo="Dientes (engrane)"><input id="foDientesInput" type="number" min={0} step={1} placeholder="Opcional" className={cx(ctl, 'mono')} /></Campo>
            <Campo id="foLineasSelect" rotulo="Líneas FFT"><select id="foLineasSelect" className={sel} defaultValue="16384"><option value="4096">4096</option><option value="8192">8192</option><option value="16384">16384</option><option value="65536">65536</option></select></Campo>
            <Campo id="foZoomInput" rotulo="Ver hasta (Hz)"><input id="foZoomInput" type="number" min={0} step={1} placeholder="Auto" className={cx(ctl, 'mono')} /></Campo>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button id="foAnalizarBtn" type="button" variant="primary"><Ico n="fa-calculator" className="mr-2" /> Analizar forma de onda</Button>
            <p id="foInfo" className="text-[11px] mono text-gray-600 dark:text-gray-400" aria-live="polite"></p>
          </div>
          <div id="foResultado" className="hidden space-y-3 border-t border-gray-200 pt-3 dark:border-gray-800">
            <dl id="foMetricas" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"></dl>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <LienzoSenal id="foOndaCanvas" rotulo="Forma de onda" aria="Forma de onda en el tiempo" />
              <LienzoSenal id="foEspectroCanvas" rotulo="Espectro (1X, 2X, 3X, GMF)" aria="Espectro de amplitud con marcas de giro y engrane" />
              <LienzoSenal id="foEnvCanvas" rotulo="Espectro de envolvente (BPFO, BPFI, BSF, FTF)" aria="Espectro de envolvente con frecuencias de falla del rodamiento" />
              <LienzoSenal id="foStftCanvas" rotulo="Espectrograma (STFT)" aria="Espectrograma: frecuencia en el tiempo" />
              <LienzoSenal id="foKurtCanvas" rotulo="Kurtograma rápido (curtosis espectral por banda)" aria="Kurtograma: curtosis espectral por nivel y banda" ancho />
            </div>
            <p id="foBandaInfo" className="text-[11px] text-gray-600 dark:text-gray-400"></p>
            <div id="foDiagnostico" className="space-y-2" aria-live="polite"></div>
            <p id="foRendimiento" className="text-[11px] text-gray-600 dark:text-gray-400"></p>
          </div>
        </Card>

        {/* Resultado del diagnóstico con visión (js/espectros-ia.js lo muestra) */}
        <section id="resultSection" className="hidden space-y-4" aria-label="Resultado del diagnóstico">
          <Card id="resultHeaderCard" className="tr-legado border-l-4 border-l-blue-500 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Falla / patrón detectado</span>
                  <span id="resultSeverityBadge" className="mp-chip mp-chip--ok">NORMAL</span>
                  <span id="resultConfidenceBadge" className={cx(insignia, 'mono')}>Confianza: —</span>
                </div>
                <h2 id="resultFallaTitle" className="text-lg font-semibold text-gray-900 dark:text-gray-50 sm:text-xl">—</h2>
                <p id="resultResumenText" className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">—</p>
              </div>
              <div className="shrink-0 text-right text-[11px] mono text-gray-600 dark:text-gray-400">
                <div id="resultContextMeta" className="font-semibold text-gray-900 dark:text-gray-50">—</div>
                <div id="resultTimestamp">—</div>
              </div>
            </div>
          </Card>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="tr-legado space-y-4 p-5 lg:col-span-7">
              <TituloTarjeta nivel={3} icono="fa-chart-simple" titulo="Lectura de picos e interpretación técnica" derecha={<span className="text-[11px] font-medium text-gray-600 dark:text-gray-400">Norma ISO 20816</span>} />
              <div id="resultPeaksContainer" className="overflow-x-auto">
                <table className="mp-table mp-table--compact w-full border-collapse text-left">
                  <thead><tr><th className="px-3 py-2">Frecuencia / Orden</th><th className="px-3 py-2">Amplitud Est.</th><th className="px-3 py-2">Interpretación espectral</th></tr></thead>
                  <tbody id="resultPeaksBody" className="divide-y divide-gray-200 text-xs dark:divide-gray-800"></tbody>
                </table>
              </div>
              <div className="space-y-1.5 rounded-md border border-gray-200 bg-gray-50 p-3.5 dark:border-gray-800 dark:bg-gray-900/50">
                <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Análisis técnico detallado</p>
                <p id="resultInterpretacionText" className="whitespace-pre-line text-xs leading-relaxed text-gray-700 dark:text-gray-300">—</p>
              </div>
            </Card>
            <Card className="tr-legado flex flex-col justify-between space-y-4 p-5 lg:col-span-5">
              <div className="space-y-4">
                <TituloTarjeta nivel={3} icono="fa-screwdriver-wrench" titulo="Recomendación operativa para SAP" derecha={<span className={insignia}>Acción sugerida</span>} />
                <div className="rounded-md border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
                  <p id="resultRecomendacionSap" className="whitespace-pre-line text-xs font-medium leading-relaxed text-gray-900 dark:text-gray-50">—</p>
                </div>
                <div id="resultVerificacionesWrap" className="space-y-2">
                  <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Verificaciones complementarias en terreno</p>
                  <ul id="resultVerificacionesList" className="list-disc space-y-1 pl-5 text-xs text-gray-700 dark:text-gray-300"></ul>
                </div>
              </div>
              <div className="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-800">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-gray-700 dark:text-gray-300" data-roles="administrador,analista">
                  <input id="updateAssetCritCheck" type="checkbox" defaultChecked className="tr-check" />
                  <span>Actualizar criticidad del equipo en <code className="mono">activos_criticos/{'{MH}'}</code> al guardar</span>
                </label>
                <div className="grid grid-cols-1 gap-2">
                  <Button id="btnSaveBitacora" type="button" data-roles="administrador,analista" variant="primary" className="w-full"><Ico n="fa-book-medical" className="mr-2" /><span>Guardar en bitácora del activo</span></Button>
                  <Button id="btnTransferInformeOm" type="button" variant="secondary" className="w-full"><Ico n="fa-file-export" className="mr-2" /><span>Transferir diagnóstico a informe OM</span></Button>
                  <Button id="btnExportPdfBottom" type="button" variant="secondary" className="w-full"><Ico n="fa-file-pdf" regular className="mr-2" /><span>Exportar ficha espectral PDF</span></Button>
                </div>
              </div>
            </Card>
          </div>
        </section>

        {/* Bitácora del activo (js/espectros-ia.js) */}
        <Card className="tr-legado overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
            <TituloTarjeta icono="fa-clock-rotate-left" titulo={<>Bitácora espectral del activo (<span id="bitacoraMhLabel" className="mono">Sin seleccionar</span>)</>} descripcion={<>Diagnósticos guardados en <code className="mono">activos_criticos/{'{MH}'}/bitacora</code></>} />
            <span id="bitacoraIaCount" className={cx(insignia, 'mono')}>0</span>
          </div>
          <div id="bitacoraIaList" className="max-h-[340px] space-y-2.5 overflow-y-auto p-5 text-xs">
            <p className="py-6 text-center text-gray-600 dark:text-gray-400">Selecciona un código <code className="mono">MH</code> para consultar sus diagnósticos espectrales registrados.</p>
          </div>
        </Card>
      </main>

      <div id="imageZoomModal" className="fixed inset-0 z-50 flex hidden items-center justify-center bg-gray-950/85 p-4 backdrop-blur-xs">
        <div className="relative flex max-h-[92vh] max-w-[95vw] flex-col items-end gap-2">
          <button type="button" data-close-modal="imageZoomModal" className="flex size-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25" aria-label="Cerrar zoom"><Ico n="fa-xmark" /></button>
          <img id="zoomedSpectrumImg" alt="Espectro ampliado" className="max-h-[84vh] max-w-[92vw] rounded-lg border border-white/20 object-contain shadow-2xl" />
        </div>
      </div>
    </>
  );
}

montarPagina(<Espectros />);
