// ============================================================================
// Centro de operaciones 360° por equipo (centro-operaciones.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/centro-operaciones.js (sin cambios) cruza Ciclos,
// Hallazgos, SAP, vibraciones/temperaturas y aceite por MH, calcula la salud
// integral y el motor de decisiones y dibuja con Chart.js (triaxial, radar, RUL,
// línea de tiempo) en los mismos <canvas>/id. Limitación conocida que se mantiene:
// el RUL no sigue el filtro global de fechas. El contenido fijo de <main> está en
// ./centro-operaciones-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido } from './centro-operaciones-secciones';

const ANCHO = 'max-w-[1600px]';

function CentroOperaciones() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <div className={cx(ANCHO, 'mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-4 pt-3 lg:px-8')}>
        <a href="./index.html" className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
          <Ico n="fa-arrow-left" /> Volver al portal principal
        </a>
        <div id="coSyncBadge" className="tr-sync flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
          <Ico n="fa-circle-check" className="text-emerald-700 dark:text-emerald-400" /> Conectado a todos los módulos Firebase
        </div>
      </div>
      <Cabecera
        ancho={ANCHO}
        titulo="Centro de operaciones 360° por equipo (MH)"
        subtitulo="Cruce integral de Ciclos · Hallazgos · Gestión SAP · Vibraciones & Temperaturas · Análisis de Aceite · Motor de Decisiones"
        insignias={<span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>}
        acciones={<div className="no-print flex flex-wrap items-center gap-2">
          <Button id="coBtnCopySummary" type="button" variant="secondary"><i aria-hidden="true" className="fa-brands fa-whatsapp mr-2 text-emerald-700 dark:text-emerald-400" /><span>Copiar resumen jefatura</span></Button>
          <Button id="coBtnPdf" type="button" variant="primary"><Ico n="fa-file-pdf" regular className="mr-2" /><span>Imprimir / PDF</span></Button>
        </div>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'tr-legado tr-centro mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<CentroOperaciones />);
