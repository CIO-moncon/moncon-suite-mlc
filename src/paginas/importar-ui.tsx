// ============================================================================
// Importar Excel (importar.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/importar.js (sin cambios) recibe los archivos (#impFiles
// y arrastre sobre #impDrop), los reconoce (importar-detector.js), arma la lista
// (#impLista), la cola y la importación en un marco invisible con la lógica de
// cada módulo, el progreso y el deshacer (data-deshacer). js/importar-tendencias.js
// (sin cambios) maneja los CSV de tendencias Dynamox (#tendSeccion). La lógica de
// import-incremental-core.js no se toca. Los bloques con data-roles los muestra u
// oculta auth.js según el rol, como siempre.
// ============================================================================
import type { ReactNode } from 'react';
import { montarPagina } from '../ui/montar';
import { Cabecera, desplazable, Ico, insigniaNeutra, Pie, thChica, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button, buttonVariants } from '../components/tremor/Button';
import { Table, TableHead, TableHeaderCell, TableRoot, TableRow } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-6xl';
const botonChico = 'py-1.5 text-xs';
const td = 'px-3 py-2.5 align-top whitespace-normal';

const GUIA: [string, string, string, string][] = [
  ['Ciclos', 'Planilla interna de ciclos, con una hoja por semana', 'Equipo y OM', 'Diario'],
  ['Control SAP', 'Export de avisos u órdenes de SAP', 'Aviso, Orden, Texto breve, Status sistema', 'Diario o semanal'],
  ['Análisis de aceite', 'Excel del laboratorio', 'Fecha muestra, viscosidad, ISO 4406', 'Cuando llega el informe'],
  ['Sensores Dynamox', 'Excel de estado de sensores de Dynamox', 'Asset, Spot, Serial, Gateway, Last Sync, Battery', 'Semanal'],
  ['Tendencias Dynamox', 'chart.csv de cada gráfico de Telemetry (pasos abajo)', 'DateTime, Horizontal (X), Axial (Y), Vertical (Z)', 'Semanal, últimos 30 días'],
  ['Hallazgos', 'Plantilla de hallazgos de MONCON', 'Área, Equipo, Componente, Técnica, Severidad, Estado', 'Cuando haya cambios'],
  ['Mediciones TAG', 'Planilla de mediciones de ruta', 'Elemento y columnas en mm/s', 'Tras cada ruta'],
];

const DESHACER: [string, string][] = [['ciclos', 'Ciclos'], ['sap', 'Control SAP'], ['aceite', 'Análisis de aceite'], ['dynamox', 'Sensores Dynamox']];

const DESTINOS_RAPIDOS: [string, string, string][] = [
  ['', 'Auto-detectar', 'fa-wand-magic-sparkles'],
  ['ciclos', 'Ciclos', 'fa-calendar-check'],
  ['sap', 'Control SAP', 'fa-clipboard-list'],
  ['aceite', 'Aceite', 'fa-oil-can'],
  ['dynamox', 'Dynamox', 'fa-wave-square'],
  ['hallazgos', 'Hallazgos', 'fa-triangle-exclamation'],
  ['mediciones', 'Mediciones TAG', 'fa-gauge-high'],
];

const PASOS: [string, string, string][] = [
  ['1', 'Sube tus archivos', 'Arrastra uno o varios Excel/CSV'],
  ['2', 'Revisa el módulo', 'Verifica destino, filas y columnas'],
  ['3', 'Confirma y guarda', 'Solo agrega nuevos y cambios reales'],
];

function Cabeza({ cols }: { cols: ReactNode[] }) {
  return (
    <TableHead>
      <TableRow>
        {cols.map((c, i) => <TableHeaderCell key={i} scope="col" className={thChica}>{c}</TableHeaderCell>)}
      </TableRow>
    </TableHead>
  );
}

function Importar() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Importar Excel"
        subtitulo="Sube todos tus Excel juntos: cada uno se reconoce y va a su módulo"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
      />

      <main id="trMain" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Card className="space-y-4 p-5" data-roles="administrador,analista">
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Pasos de importación">
            {PASOS.map(([num, tit, desc]) => (
              <li key={num} className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-800 dark:bg-gray-900/50">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{num}</span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-gray-900 dark:text-gray-50">{tit}</div>
                  <div className="truncate text-[11px] text-gray-600 dark:text-gray-400">{desc}</div>
                </div>
              </li>
            ))}
          </ol>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Destino antes de subir (opcional)</span>
            <div id="impModuloRapido" className="flex flex-wrap gap-1.5" role="group" aria-label="Pre-seleccionar módulo de destino">
              {DESTINOS_RAPIDOS.map(([val, label, ico]) => (
                <button
                  key={val || 'auto'}
                  type="button"
                  data-mod-rapido={val}
                  aria-pressed={val === '' ? 'true' : 'false'}
                  className={cx(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition',
                    val === ''
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'
                  )}
                >
                  <Ico n={ico} className="text-[11px]" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <label id="impDrop" htmlFor="impFiles" className="tr-soltar flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50/60 px-6 py-9 text-center transition hover:border-blue-400 hover:bg-blue-50/40 dark:border-gray-700 dark:bg-gray-900/30 dark:hover:border-blue-500 dark:hover:bg-blue-950/20">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400">
              <Ico n="fa-file-arrow-up" className="text-xl" />
            </span>
            <span id="impDropTitulo" className="text-sm font-semibold text-gray-900 dark:text-gray-50">Arrastra aquí tus Excel o CSV, o pulsa para elegirlos</span>
            <span className="max-w-xl text-xs text-gray-600 dark:text-gray-400">Ciclos, Control SAP, Aceite, Dynamox (Excel y CSV de tendencias), Hallazgos y Mediciones TAG. Puedes subir varios a la vez.</span>
            <span className={cx(buttonVariants({ variant: 'primary' }), 'mt-1 py-1.5 text-xs')}>
              <Ico n="fa-folder-open" className="mr-1.5" />
              Elegir archivos Excel / CSV
            </span>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Formatos soportados: .xlsx · .xls · .xlsm · .csv</span>
          </label>
          <input id="impFiles" type="file" multiple accept=".xlsx,.xls,.xlsm,.csv" className="sr-only" />
          <p id="impEstado" className="text-xs text-gray-600 dark:text-gray-400" role="status" aria-live="polite"></p>
          <div id="impProgresoWrap" className="hidden space-y-1.5 rounded-md border border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-gray-900/50" role="status" aria-live="polite">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span id="impProgresoTitulo" className="font-medium text-gray-900 dark:text-gray-50">Procesando archivos…</span>
              <div className="flex items-center gap-2 shrink-0">
                <span id="impProgresoPct" className="mono font-medium tabular-nums text-gray-700 dark:text-gray-300">0%</span>
                <Button id="impCancelar" type="button" variant="secondary" className="hidden py-1 px-2.5 text-[11px]">Cancelar</Button>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
              <div id="impProgresoBar" className="h-full rounded-full bg-blue-600 transition-all duration-200 dark:bg-blue-500" style={{ width: '0%' }}></div>
            </div>
            <p id="impProgresoDetalle" className="text-xs text-gray-600 dark:text-gray-400"></p>
          </div>
        </Card>

        <Card id="impListaWrap" className="hidden space-y-3 p-5" aria-labelledby="impListaTitulo" role="region">
          <TituloTarjeta
            id="impListaTitulo"
            icono="fa-list-check"
            titulo="Archivos reconocidos"
            descripcion="Revisa el módulo de cada archivo; puedes cambiarlo si no corresponde. Cada uno se abre en su módulo con la vista previa de siempre antes de guardar."
            derecha={<>
              <Button id="impLimpiarListos" type="button" variant="secondary" className={cx(botonChico, 'hidden')}>Limpiar listos</Button>
              <Button id="impLimpiar" type="button" variant="secondary" className={botonChico}>Quitar todos</Button>
              <Button id="impIniciar" type="button" variant="primary" className={botonChico}>Importar en orden</Button>
            </>}
          />
          <div id="impResumenLote" className="hidden rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-300" role="status" aria-live="polite"></div>
          <TableRoot {...desplazable('Archivos reconocidos')}>
            <Table className="tr-tabla text-xs">
              <Cabeza cols={['Archivo', 'Módulo', 'Registros', 'Seguridad', 'Por qué', 'Estado', <span key="acc" className="sr-only">Acciones</span>]} />
              <tbody id="impLista"></tbody>
            </Table>
          </TableRoot>
        </Card>

        <Card className="p-0 overflow-hidden" aria-labelledby="guiaTitulo" role="region">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 hover:bg-gray-50 dark:hover:bg-gray-900/40">
              <div>
                <h2 id="guiaTitulo" className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-50">
                  <Ico n="fa-table" className="text-gray-500 dark:text-gray-400" />
                  Qué subir, siempre los mismos archivos
                </h2>
                <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Referencia rápida de columnas con las que se reconoce cada módulo.</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
                <span>Ver guía</span>
                <Ico n="fa-chevron-down" className="transition group-open:rotate-180" />
              </span>
            </summary>
            <div className="border-t border-gray-200 px-5 py-4 dark:border-gray-800">
              <TableRoot {...desplazable('Qué subir')}>
                <Table className="tr-tabla text-xs">
                  <Cabeza cols={['Módulo', 'Archivo', 'Columnas con que se reconoce', 'Cada cuánto']} />
                  <tbody className="divide-y divide-gray-200 text-gray-700 dark:divide-gray-800 dark:text-gray-300">
                    {GUIA.map(([m, a, c, f]) => (
                      <tr key={m}>
                        <td className={cx(td, 'font-medium text-gray-900 dark:text-gray-50 whitespace-nowrap')}>{m}</td>
                        <td className={td}>{a}</td>
                        <td className={td}>{c}</td>
                        <td className={cx(td, 'whitespace-nowrap')}>{f}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableRoot>
            </div>
          </details>
        </Card>

        <Card id="tendSeccion" className="space-y-3 p-5" data-roles="administrador,analista" aria-labelledby="tendTitulo" role="region">
          <TituloTarjeta id="tendTitulo" icono="fa-file-csv" titulo="Tendencias Dynamox (CSV de gráficos)" />
          <ol className="list-decimal space-y-1 pl-5 text-xs leading-5 text-gray-700 dark:text-gray-300">
            <li>En Dynamox, abre la máquina y el punto, y entra a la pestaña <strong className="font-semibold">Telemetry</strong>.</li>
            <li>Elige el rango de fechas, por ejemplo los últimos 30 días. Si no hay datos en el rango, el gráfico sale vacío.</li>
            <li>En cada gráfico (<strong className="font-semibold">Velocity RMS</strong>, <strong className="font-semibold">Acceleration RMS</strong> y <strong className="font-semibold">Temperature</strong>) abre el menú ≡ y elige <strong className="font-semibold">Download data as CSV</strong>.</li>
            <li>Opcional: renombra el archivo como <span className="mono">MH3304_01_vel.csv</span>, <span className="mono">_acel</span> o <span className="mono">_temp</span>. Así el punto y la métrica se completan solos.</li>
            <li>Arrástralos aquí o al recuadro de arriba. El CSV de espectro no va aquí: súbelo en Espectros IA.</li>
          </ol>
          <p className="text-xs leading-5 text-gray-600 dark:text-gray-400">Se guarda un valor por día: el máximo de cada eje. La velocidad alimenta la tendencia 360° y la RUL del equipo. Lo que ya está en la base no se repite, y se deshace con el botón Sensores Dynamox.</p>
          <div className="flex flex-wrap items-center gap-2">
            <a href="./dynamox-prueba.html" className={cx(buttonVariants({ variant: 'secondary' }), botonChico)}><Ico n="fa-flask" className="mr-2" /><span>Probar un CSV sin subirlo</span></a>
            <label htmlFor="tendFiles" className={cx(buttonVariants({ variant: 'secondary' }), botonChico, 'cursor-pointer')}><Ico n="fa-file-csv" className="mr-2" /><span>Elegir CSV de Dynamox</span></label>
          </div>
          <input id="tendFiles" type="file" multiple accept=".csv" className="sr-only" />
          <datalist id="tendSensores"></datalist>
          <div id="tendTablaWrap" className="hidden space-y-3">
            <TableRoot {...desplazable('CSV de tendencias')}>
              <Table className="tr-tabla text-xs">
                <Cabeza cols={['Archivo', 'Punto Dynamox', 'Métrica', <span key="acc" className="sr-only">Acciones</span>]} />
                <tbody id="tendLista"></tbody>
              </Table>
            </TableRoot>
            <div className="flex justify-end">
              <Button id="tendSubir" type="button" variant="primary" className={botonChico} disabled>Revisar y subir</Button>
            </div>
          </div>
          <p id="tendEstado" className="text-xs text-gray-600 dark:text-gray-400" role="status" aria-live="polite"></p>
        </Card>

        <Card className="space-y-3 p-5" data-roles="administrador,analista">
          <TituloTarjeta icono="fa-rotate-left" titulo="Deshacer la última importación"
            descripcion="Quita lo que agregó la última carga del módulo y devuelve lo que cambió a como estaba." />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {DESHACER.map(([k, t]) => (
              <div key={k} className="flex flex-col gap-1">
                <Button type="button" data-deshacer={k} variant="secondary" className={botonChico}>{t}</Button>
                <span data-deshacer-info={k} className="px-2 text-xs text-gray-600 dark:text-gray-400"></span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="hidden p-5" data-roles="usuario">
          <p className="text-sm text-gray-700 dark:text-gray-300">Tu perfil es de solo lectura. Para importar archivos se necesita perfil de analista o administrador.</p>
        </Card>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<Importar />);
