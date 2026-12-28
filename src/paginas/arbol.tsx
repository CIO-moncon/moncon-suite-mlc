// ============================================================================
// Árbol de activos (activos.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/arbol-activos.js (sin cambios) lee activos_criticos y el
// resumen de equipos, arma el árbol faena → área → equipo → componente y lo
// escribe en #arbolHost; el buscador #arbolBuscar filtra y #arbolTotal cuenta.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Pie, Volver, campo, insigniaNeutra } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-5xl';

function Activos() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Árbol de activos"
        subtitulo="Faena, área, equipo y componente, con el peor estado de cada rama"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
      />

      <main id="trMain" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-4 px-4 py-6 lg:px-8')}>
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="arbolBuscar" className="sr-only">Buscar equipo, componente o área</label>
            <input id="arbolBuscar" type="search" autoComplete="off" placeholder="Buscar equipo, componente o área" className={cx(campo, 'min-w-[200px] flex-1')} />
            <span id="arbolTotal" className="text-xs text-gray-600 tabular-nums dark:text-gray-400" role="status"></span>
          </div>
          {/* El árbol lo escribe js/arbol-activos.js (details/summary con chips de semáforo) */}
          <div id="arbolHost" className="tr-legado tr-arbol"></div>
        </Card>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<Activos />);
