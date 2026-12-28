// ============================================================================
// Informes técnicos por equipo · OM / MH SAP (informes-om.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/informes-om.js (sin cambios) lee activos_criticos y el
// historial de informes, arma la evaluación por componente, la firma (canvas
// firmaInspectorCanvas) y el historial en los mismos id, engancha los botones
// por id (btnGeneratePdfTop, btnSaveAndEmitPdf, btnPreviewPdfOnly…) y emite el
// PDF oficial con js/pdf-report.js (jsPDF, siempre blanco). La impresión del
// navegador sale en blanco y sin la barra ni el pie de la suite
// (css/tremor-paginas.css, @media print). El contenido fijo de <main> y los
// diálogos están en ./informes-om-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button, buttonVariants } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './informes-om-secciones';

const ANCHO = 'max-w-[1600px]';
const archivo = cx(buttonVariants({ variant: 'secondary' }), 'cursor-pointer gap-2');

function InformesOm() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <div className={cx(ANCHO, 'mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-4 pt-3 lg:px-8')}>
        <a href="./index.html" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
          <Ico n="fa-arrow-left" /> Volver al portal principal
        </a>
        <div id="syncStatusBadge" className="tr-sync flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
          <Ico n="fa-circle-notch fa-spin" /><span>Conectando con Firebase…</span>
        </div>
      </div>
      <Cabecera
        ancho={ANCHO}
        titulo="Informes técnicos por equipo · OM / MH SAP"
        subtitulo="CPF Ingeniería Ltda · Emisión de informes ejecutivos por MH, trazabilidad de cambios de componentes y sincronización automática con Control SAP"
        insignias={<>
          <span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>
          <span className={insigniaNeutra}>activos_criticos · Respaldo SAP</span>
        </>}
        acciones={<>
          <Button id="btnOpenCloneModal" type="button" variant="secondary" data-roles="administrador,analista" className="gap-2" title="Duplicar un MH existente en activos_criticos hacia un equipo similar">
            <Ico n="fa-clone" /><span>Clonar equipo similar</span>
          </Button>
          <label data-roles="administrador,analista" className={archivo} title="Importar lecturas de vibración/temperatura desde Excel Dynamox (.xlsx, .xls, .csv)">
            <Ico n="fa-file-excel" className="text-amber-700 dark:text-amber-400" /><span>Importar Excel Dynamox</span>
            <input type="file" id="dynamoxExcelInput" accept=".xlsx,.xls,.csv" className="hidden" aria-label="Importar Excel Dynamox" />
          </label>
          <Button id="btnGeneratePdfTop" type="button" variant="primary" className="gap-2" title="Guardar informe técnico y generar PDF oficial para subir a SAP">
            <Ico n="fa-file-pdf" regular /><span>Generar PDF OM SAP</span>
          </Button>
        </>}
      />

      <main id="trMain" className={cx(ANCHO, 'tr-legado tr-informes mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado tr-informes"><Modales /></div>
    </>
  );
}

montarPagina(<InformesOm />);
