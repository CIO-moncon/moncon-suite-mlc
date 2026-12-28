// ============================================================================
// Análisis de aceite (analisis-aceite.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/analisis-aceite.js (sin cambios) lee y guarda las
// muestras, importa el Excel histórico y el PDF del laboratorio, calcula el
// diagnóstico automático (desgaste, contaminación, aditivos, ISO 4406, viscosidad,
// Ferrocheck), escribe tablas y campos (.val-input, .sev-*) en los mismos id,
// dibuja sus <canvas> y abre/cierra el diálogo de PDF multi-equipo con la clase
// hidden; js/importar-cola.js se sigue cargando. El contenido fijo de <main> y el
// diálogo están en ./analisis-aceite-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button, buttonVariants } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './analisis-aceite-secciones';

const ANCHO = 'max-w-[1600px]';
const archivo = (v: 'primary' | 'secondary', extra = '') => cx(buttonVariants({ variant: v }), 'cursor-pointer gap-2', extra);

function AnalisisAceite() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <div className={cx(ANCHO, 'mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-4 pt-3 lg:px-8')}>
        <a href="./index.html" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
          <Ico n="fa-arrow-left" /> Volver al portal principal
        </a>
        <div id="oilSyncBadge" className="tr-sync flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
          <Ico n="fa-circle-check" className="text-emerald-700 dark:text-emerald-400" /> Sincronizado con Firebase
        </div>
      </div>
      <Cabecera
        ancho={ANCHO}
        titulo="Análisis de aceite — tribología y tendencias"
        subtitulo="Desgaste PPM · Contaminación · Aditivos · Partículas (p/ml) · ISO 4406 · Viscosidad @100°C · Ferrocheck · Diagnóstico Automático"
        insignias={<span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>}
        acciones={<>
          <label data-roles="administrador,analista" className={archivo('primary', 'moncon-oculto-importar')}>
            <Ico n="fa-file-excel" /><span>Cargar Excel histórico</span>
            <input id="oilImportFile" type="file" accept=".xlsx,.xls" multiple className="hidden" />
          </label>
          <label data-roles="administrador,analista" className={archivo('secondary')} title="Lee el PDF del laboratorio y crea una muestra nueva para revisar antes de guardar">
            <Ico n="fa-file-pdf" regular /><span>Leer PDF laboratorio</span>
            <input id="oilPdfLabFile" type="file" accept="application/pdf,.pdf" className="hidden" />
          </label>
          <Button id="oilBtnNewSample" data-roles="administrador,analista" type="button" variant="secondary"><Ico n="fa-plus" className="mr-2" /><span>Nueva muestra</span></Button>
          <Button id="oilBtnEdit" data-roles="administrador,analista" type="button" variant="secondary"><Ico n="fa-pen-to-square" className="mr-2" /><span>Editar</span></Button>
          <Button id="oilBtnSave" data-roles="administrador,analista" type="button" variant="primary"><Ico n="fa-floppy-disk" className="mr-2" /><span>Guardar</span></Button>
          <Button id="oilBtnPdf" type="button" variant="secondary"><Ico n="fa-file-pdf" regular className="mr-2" /><span>PDF</span></Button>
          <Button id="oilBtnArchivos" type="button" variant="secondary" title="Ver los Excel subidos y equipos cargados; eliminar o restaurar (administrador)"><Ico n="fa-folder-open" className="mr-2" /><span>Archivos subidos</span></Button>
          <Button id="oilBtnBatchPdf" type="button" variant="secondary" title="Generar PDF consolidado de varios equipos o los subidos hoy"><Ico n="fa-layer-group" className="mr-2" /><span>PDF Multi-Equipo</span></Button>
        </>}
      />

      <main id="trMain" className={cx(ANCHO, 'tr-legado tr-aceite mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado"><Modales /></div>
    </>
  );
}

montarPagina(<AnalisisAceite />);
