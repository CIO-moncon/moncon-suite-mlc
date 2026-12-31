// ============================================================================
// Control de sensores Dynamox (sensores-dynamox.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/dynamox.js (sin cambios) importa los reportes Dynamox
// (XLSX/CSV), lleva el control de gateways y descargas manuales, arma KPI,
// filtros rápidos (.quick-pill + is-active), tablas y diálogos (clase hidden)
// en los mismos id y dibuja sus <canvas>; js/importar-cola.js se sigue cargando.
// El contenido fijo de <main> y los diálogos están en ./sensores-dynamox-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie, Volver } from '../ui/comunes';
import { Button, buttonVariants } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './sensores-dynamox-secciones';

const ANCHO = 'max-w-[1600px]';
const archivo = cx(buttonVariants({ variant: 'primary' }), 'moncon-oculto-importar cursor-pointer gap-2');

function SensoresDynamox() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Control de sensores Dynamox"
        subtitulo="CPF Ingeniería Ltda · Carga directa de reporte Dynamox, control de Gateways y descargas manuales en terreno"
        insignias={<>
          <span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>
          <span className={insigniaNeutra}>DynaLogger · gateway + Terreno</span>
          <span
            id="ultimaActualizacionExcelBadge"
            className={cx(insigniaNeutra, 'hidden mono')}
            title="Última actualización mediante Excel importado"
          ></span>
        </>}
        acciones={<>
          <label data-roles="administrador,analista" className={archivo} title="Subir 1 reporte Excel o varios CSV exportados desde Dynamox (.xlsx, .xls, .csv)">
            <Ico n="fa-file-excel" /><span>Cargar reportes Dynamox</span>
            <input type="file" id="dynamoxFileInput" accept=".xlsx,.xls,.csv" multiple className="hidden" />
          </label>
          <Button id="btnNuevoSensor" type="button" variant="secondary" data-roles="administrador,analista" aria-label="Nuevo sensor"><Ico n="fa-plus" className="sm:mr-2" /><span className="hidden sm:inline">Nuevo sensor</span></Button>
          <Button id="btnExportInformeTecnicoPdf" type="button" variant="secondary" title="Exportar Informe Técnico Ejecutivo PDF con KPIs, Gateways, Resumen por Área y Plan de Acción"><Ico n="fa-file-contract" className="mr-2" /><span>Informe técnico PDF</span></Button>
          <Button id="btnExportPdf" type="button" variant="primary" title="Exportar Hoja de Ruta PDF con los sensores visibles según filtros actuales"><Ico n="fa-file-pdf" regular className="mr-2" /><span>Hoja de ruta PDF</span></Button>
          <Button id="btnExportCsv" type="button" variant="secondary" title="Exportar sensores filtrados a CSV" aria-label="Exportar sensores filtrados a CSV"><Ico n="fa-download" className="lg:mr-2" /><span className="hidden lg:inline">CSV</span></Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'tr-legado tr-dynamox mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado"><Modales /></div>
    </>
  );
}

montarPagina(<SensoresDynamox />);
