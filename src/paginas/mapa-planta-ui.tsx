// ============================================================================
// Mapa interactivo multi-nivel y criticidad (mapa-planta.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/mapa-planta.js (sin cambios) lee activos_criticos, crea
// el mapa Leaflet en #plantMap (satélite ESRI con respaldo OSM, o plano
// esquemático por nivel), pinta los pines L.divIcon (.mh-pin), el mapa de calor
// (Leaflet.heat bajo demanda), el selector de niveles (.level-btn), la ficha
// rápida, el expediente y los gráficos Chart.js en los mismos id, y engancha
// los botones por id (btnCenterPlant, btnTogglePlaceMode, btnExportPdfTop…).
// Leaflet 1.9.4 se sigue cargando desde el <head> con SRI. Los estilos propios
// de main (pines, #plantMap, .level-btn, teselas) están en css/tremor-paginas.css
// bajo .tr-mapa. El contenido fijo de <main> y el expediente están en
// ./mapa-planta-secciones.tsx.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie } from '../ui/comunes';
import { Button } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Contenido, Modales } from './mapa-planta-secciones';

const ANCHO = 'max-w-[1640px]';

function MapaPlanta() {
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
        titulo="Mapa interactivo multi-nivel y criticidad"
        subtitulo={<>Geolocalización satelital y planos por nivel (-2 a +3) de <code className="mono">activos_criticos</code> con ranking de concentración crítica por área</>}
        insignias={<>
          <span id="plantaBadge" className={insigniaNeutra}>Mina Los Colorados</span>
          <span className={cx(insigniaNeutra, 'mono')}>-28.29083, -70.81222</span>
        </>}
        acciones={<>
          <Button id="btnCenterPlant" type="button" variant="secondary" className="gap-2" title="Centrar el mapa en las coordenadas calibradas de planta">
            <Ico n="fa-crosshairs" /><span>Centrar en planta</span>
          </Button>
          <Button id="btnTogglePlaceMode" type="button" variant="secondary" data-roles="administrador,analista" className="gap-2" title="Activar posicionamiento en 1 clic sobre el mapa">
            <Ico n="fa-location-dot" className="text-amber-700 dark:text-amber-400" /><span id="btnTogglePlaceLabel">Ubicar / Editar Coordenadas</span>
          </Button>
          <Button id="btnExportPdfTop" type="button" variant="primary" className="gap-2" title="Exportar resumen de criticidad por área y nivel en PDF corporativo">
            <Ico n="fa-file-pdf" regular /><span>Exportar PDF áreas</span>
          </Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'tr-legado tr-mapa mx-auto w-full flex-1 space-y-5 px-4 py-5 lg:px-8')}>
        <Contenido />
      </main>

      <Pie ancho={ANCHO} />
      <div className="tr-legado tr-mapa"><Modales /></div>
    </>
  );
}

montarPagina(<MapaPlanta />);
