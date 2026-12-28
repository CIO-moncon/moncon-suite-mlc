// ============================================================================
// Control gestión SAP (control-sap.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/control-sap.js (sin cambios) lee y guarda las órdenes
// SAP, arma KPI, adherencia PMS, Pareto de desviaciones, consolidado, tablas y
// formularios en los mismos id, dibuja sus gráficos Chart.js en los mismos
// <canvas> (adherenceChart, deviationsChart, consolidadoChart), abre/cierra los
// diálogos con la clase hidden y engancha los botones por id (btnNuevaOrden,
// btnWhatsappReport, btnExportPdfConsolidado, btnExportCsv…). importar-cola.js
// se sigue cargando. El contenido fijo de <main> y los diálogos están en
// ./control-sap-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button, buttonVariants } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './control-sap-secciones';

const ANCHO = 'max-w-[1600px]';
const archivo = cx(buttonVariants({ variant: 'primary' }), 'moncon-oculto-importar cursor-pointer gap-2');

function ControlSap() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <div className={cx(ANCHO, 'mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-4 pt-3 lg:px-8')}>
        <a href="./index.html" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
          <Ico n="fa-arrow-left" /> Volver al portal principal
        </a>
      </div>
      <Cabecera
        ancho={ANCHO}
        titulo="Control gestión SAP (PMS & KPI)"
        subtitulo="CPF Ingeniería Ltda · Seguimiento de órdenes PMS, cumplimiento de adjuntos técnicos, cierres CTEC y reprogramación"
        insignias={<>
          <span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>
          <span id="activeWeekBadge" className={insigniaNeutra}>IW38 / IW39 · adherencia PMS</span>
        </>}
        acciones={<>
          <label data-roles="administrador,analista" className={archivo} title="Subir reporte SAP IW38/IW39 o planilla interna (.xlsx, .xls, .csv)">
            <Ico n="fa-file-excel" /><span>Cargar Excel SAP</span>
            <input type="file" id="sapFileInput" accept=".xlsx,.xls,.csv" className="hidden" aria-label="Cargar Excel SAP" />
          </label>
          <Button id="btnNuevaOrden" type="button" variant="secondary" data-roles="administrador,analista" className="gap-2" aria-label="Nueva orden">
            <Ico n="fa-plus" /><span className="hidden sm:inline">Nueva orden</span>
          </Button>
          <Button id="btnWhatsappReport" type="button" variant="secondary" className="gap-2" title="Generar resumen diario listo para copiar y enviar por WhatsApp a jefatura">
            <i aria-hidden="true" className="fa-brands fa-whatsapp text-emerald-700 dark:text-emerald-400" /><span>Reporte WhatsApp</span>
          </Button>
          <Button id="btnExportPdfConsolidado" type="button" variant="primary" className="gap-2" title="Exportar Informe PDF Consolidado (KPIs, Gráficos, Resumen por Área, Emergentes y Detalle Operativo al día)">
            <Ico n="fa-file-pdf" regular /><span>Informe PDF consolidado</span>
          </Button>
          <Button id="btnExportCsv" type="button" variant="secondary" className="gap-2" title="Exportar órdenes filtradas a CSV" aria-label="Exportar CSV">
            <Ico n="fa-download" /><span className="hidden lg:inline">CSV</span>
          </Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'tr-legado tr-sap mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado tr-sap"><Modales /></div>
    </>
  );
}

montarPagina(<ControlSap />);
