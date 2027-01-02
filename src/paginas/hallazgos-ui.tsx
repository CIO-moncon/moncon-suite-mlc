// ============================================================================
// Hallazgos y seguimiento MONCON (hallazgos.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/hallazgos.js (sin cambios) lee y guarda los hallazgos
// (escrituras por registro en moncon_hallazgos_v4/{id}), arma KPI, tablas,
// reincidencias e historial en los mismos id, abre/cierra los diálogos con la
// clase hidden y expone las funciones globales que llaman los botones
// (openNewFindingModal, exportPdfReport, closeModal…; mismos nombres que los
// onclick de main). js/hallazgos-terreno-bridge.js e importar-cola.js se siguen
// cargando. El contenido fijo de <main> y los diálogos están en
// ./hallazgos-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button, buttonVariants } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './hallazgos-secciones';

const ANCHO = 'max-w-[1600px]';
const w = window as any;
const secundario = cx(buttonVariants({ variant: 'secondary' }), 'gap-2');
const archivo = cx(secundario, 'moncon-oculto-importar cursor-pointer');

function Hallazgos() {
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
        titulo="Hallazgos y seguimiento MONCON"
        subtitulo="CPF Ingeniería Ltda · Registro, Seguimiento y Reincidencia por Activo · Sincronizado con Control de Ciclos"
        insignias={<>
          <span className={insigniaNeutra}>Mina Los Colorados</span>
          <span className={insigniaNeutra}>Terreno + plataformas + historial</span>
        </>}
        acciones={<>
          <Button type="button" variant="primary" onClick={() => w.openNewFindingModal()} data-roles="administrador,analista" data-write-action="1" className="gap-2">
            <Ico n="fa-plus" /><span>Nuevo hallazgo</span>
          </Button>
          <label data-roles="administrador,analista" data-write-action="1" className={archivo} title="Importar hallazgos desde Excel (.xlsx) o respaldo JSON">
            <Ico n="fa-file-import" className="text-gray-500 dark:text-gray-400" />
            <span className="hidden sm:inline">Importar Excel / JSON</span>
            <input type="file" id="importFileInput" accept=".xlsx,.xls,.json" className="hidden" aria-label="Importar hallazgos desde Excel o JSON" />
          </label>
          <Button type="button" variant="secondary" onClick={() => w.downloadExcelTemplate()} data-roles="administrador,analista" className="moncon-oculto-importar gap-2" title="Descargar plantilla Excel con el formato exacto" aria-label="Descargar plantilla Excel">
            <Ico n="fa-file-excel" className="text-emerald-700 dark:text-emerald-400" /><span className="hidden lg:inline">Plantilla .xlsx</span>
          </Button>
          <a href="./paradas.html" className={secundario} title="Abrir Paradas de Planta y Certificación Post-Partida" aria-label="Paradas de planta">
            <Ico n="fa-calendar-check" className="text-gray-500 dark:text-gray-400" /><span className="hidden xl:inline">Paradas</span>
          </a>
          <a href="./confiabilidad.html" className={secundario} title="Abrir Confiabilidad, Bad Actors y ROI" aria-label="Confiabilidad y ROI">
            <Ico n="fa-ranking-star" className="text-gray-500 dark:text-gray-400" /><span className="hidden xl:inline">ROI</span>
          </a>
          <Button type="button" variant="secondary" onClick={() => w.openGerenciaModal()} data-roles="administrador,analista" data-write-action="1" className="gap-2" title="Leer pantallazo de WhatsApp y generar minuta gerencial" aria-label="Minuta gerencia (IA OCR)">
            <Ico n="fa-wand-magic-sparkles" className="text-gray-500 dark:text-gray-400" /><span className="hidden md:inline">Minuta gerencia (IA OCR)</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => w.openWhatsappReport()} className="gap-2" title="Reporte WhatsApp" aria-label="Reporte WhatsApp">
            <i aria-hidden="true" className="fa-brands fa-whatsapp text-emerald-700 dark:text-emerald-400" /><span className="hidden md:inline">Reporte WhatsApp</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => w.exportAmenazasPptx()} className="gap-2" title="Descargar presentación PowerPoint editable (comparativo semanal)">
            <Ico n="fa-file-export" className="text-rose-700 dark:text-rose-400" /><span className="hidden md:inline">PPTX</span>
          </Button>
          <Button type="button" variant="primary" onClick={() => w.exportPdfReport()} className="gap-2" title="Elegir qué hallazgos van al PDF corporativo">
            <Ico n="fa-file-pdf" regular /><span>PDF</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => w.abrirRevisionFotos()} data-roles="administrador" className="gap-2" title="Revisar fotos guardadas en Base64 y migrarlas a Cloudinary (solo administrador)" aria-label="Revisar fotos">
            <Ico n="fa-images" className="text-gray-500 dark:text-gray-400" /><span className="hidden xl:inline">Revisar fotos</span>
          </Button>
          <Button type="button" variant="secondary" onClick={() => w.exportBackupJSON()} data-roles="administrador,analista" title="Exportar respaldo completo con fotos (.json)" aria-label="Exportar respaldo completo con fotos (.json)">
            <Ico n="fa-floppy-disk" />
          </Button>
        </>}
      />

      <main id="trMain" className={cx(ANCHO, 'tr-legado tr-hallazgos mx-auto w-full flex-1 space-y-6 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado"><Modales /></div>
    </>
  );
}

montarPagina(<Hallazgos />);
