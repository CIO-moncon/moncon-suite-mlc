// ============================================================================
// Control de ciclos MONCON (ciclos.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/ciclos.js (sin cambios) lee y guarda los ciclos, arma
// KPI, cumplimiento por área, consolidado, historial y proyección PMS en los
// mismos id, dibuja sus <canvas>, abre/cierra los diálogos con la clase hidden y
// expone las funciones globales que llaman los botones (switchTab, closeModal,
// exportPdfReport…; mismos nombres que los onclick de main). Las claves no-MH
// (_ruf_rul) y el informe semanal (js/presentacion-semanal.js) y de gestión
// (js/informe-gestion.js) no cambian. El contenido fijo de <main> y los diálogos
// están en ./ciclos-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button, buttonVariants } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './ciclos-secciones';

const ANCHO = 'max-w-[1600px]';
const w = window as any;
const archivo = cx(buttonVariants({ variant: 'primary' }), 'moncon-oculto-importar cursor-pointer gap-2');

function Ciclos() {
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
        titulo="Control de ciclos MONCON"
        subtitulo="CPF Ingeniería Ltda · Ciclo estándar 28D + seguimientos personalizados"
        insignias={<>
          <span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>
          <span id="pmsBadge" className={insigniaNeutra}>Consolidado PMS49</span>
        </>}
        acciones={<>
          <div className="flex h-9 items-center gap-2 rounded-md border border-gray-300 bg-white px-3 shadow-xs dark:border-gray-800 dark:bg-gray-950">
            <Ico n="fa-calendar-check" regular className="text-xs text-gray-500 dark:text-gray-400" />
            <span className="hidden text-xs text-gray-600 sm:inline dark:text-gray-400">Fecha corte:</span>
            <input type="date" id="refDateInput" aria-label="Fecha de corte" className="mono bg-transparent text-xs font-semibold text-gray-900 focus:outline-hidden dark:text-gray-50 dark:[color-scheme:dark]" />
          </div>
          <label data-roles="administrador,analista" className={archivo}>
            <Ico n="fa-file-excel" /><span>Cargar Excel (.xlsx)</span>
            <input type="file" id="excelFileInput" accept=".xlsx,.xls" className="hidden" />
          </label>
          <a id="btnVentanaSeguimientos" href="./seguimientos.html" className={cx(buttonVariants({ variant: 'secondary' }))} title="Abrir el módulo Seguimientos (un registro por seguimiento, con su historial). Ciclos acotados y emergentes 4 mediciones siguen en la pestaña Seguimientos de esta página.">
            <Ico n="fa-crosshairs" className="mr-2 text-purple-700 dark:text-purple-400" />
            <span>Seguimientos</span>
            <span id="hdrSegBadge" className="ml-1.5 rounded-full bg-purple-100 px-1.5 py-0.5 text-[11px] font-bold text-purple-900 dark:bg-purple-950/70 dark:text-purple-200 mono">0</span>
          </a>
          <Button type="button" variant="secondary" onClick={() => w.openWhatsappModal()} title="Reporte WhatsApp"><i aria-hidden="true" className="fa-brands fa-whatsapp mr-2 text-emerald-700 dark:text-emerald-400" /><span className="hidden md:inline">Reporte WhatsApp</span></Button>
          <Button type="button" variant="secondary" onClick={() => w.abrirPresentacionSemanal()} title="Presentación semanal en PowerPoint: indicadores, cumplimiento por área, tendencia, no realizadas y hallazgos activos"><Ico n="fa-chart-column" className="mr-2" /><span className="hidden md:inline">Presentación semanal</span></Button>
          <Button type="button" variant="secondary" onClick={() => w.abrirInformeGestion()} title="Informe de gestión mensual: cumplimiento, emergentes y no realizadas"><Ico n="fa-file-invoice" className="mr-2" /><span className="hidden md:inline">Informe de gestión</span></Button>
          <Button type="button" variant="primary" onClick={() => w.exportPdfReport()} title="Generar PDF corporativo del consolidado"><Ico n="fa-file-pdf" regular className="mr-2" /><span>PDF</span></Button>
          <Button type="button" variant="secondary" onClick={() => w.exportConsolidatedCSV()} title="Exportar consolidado actual a CSV"><Ico n="fa-download" className="lg:mr-2" /><span className="hidden lg:inline">Exportar CSV</span></Button>
          <Button type="button" variant="secondary" onClick={() => w.resetToBaseHistory()} data-roles="administrador,analista" title="Restaurar historial base Sem 01–49" aria-label="Restaurar historial base Sem 01–49"><Ico n="fa-rotate-left" /></Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'tr-legado tr-ciclos mx-auto w-full flex-1 space-y-6 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado"><Modales /></div>
    </>
  );
}

montarPagina(<Ciclos />);
