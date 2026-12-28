// ============================================================================
// Biblioteca técnica (biblioteca.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/biblioteca-tecnica.js (sin cambios; contenido en
// biblioteca-contenido.js con su ?v= propio) escribe Conceptos, Glosario, Máquinas
// y el Buscador técnico; js/biblioteca-componentes-ui.js (sin cambios) escribe
// Rodamientos y equipos; js/biblioteca-simulador.js (sin cambios) alterna las
// pestañas (.tab-btn[data-tab] / [data-goto] + clase hidden de cada panel), dibuja
// espectro, forma de onda, órbita y envolvente con Chart.js en sus <canvas> y arma
// el catálogo de fallas. El contenido fijo de Guía rápida, Simulador y Catálogo
// está en ./biblioteca-secciones.tsx con los mismos id y data-*.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, insigniaNeutra, Pie, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { cx } from '../components/tremor/utils/cx';
import { Catalogo, GuiaRapida, Simulador } from './biblioteca-secciones';

const ANCHO = 'max-w-7xl';

const PESTANAS: [string, string | null, string][] = [
  ['conceptos', 'fa-book-open', 'Conceptos'],
  ['glosario', 'fa-spell-check', 'Glosario'],
  ['maquinas', 'fa-industry', 'Máquinas'],
  ['componentes', null, 'Rodamientos y equipos'],
  ['buscar', 'fa-magnifying-glass', 'Buscador técnico'],
  ['sim', 'fa-wave-square', 'Simulador de espectros'],
  ['catalog', 'fa-table-list', 'Catálogo de fallas'],
  ['docs', 'fa-book', 'Guía rápida'],
];

function Cifra({ titulo, valor, nota }: { titulo: string; valor: string; nota: string }) {
  return (
    <div className="rounded-md border border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-gray-900/50">
      <div className="text-xs font-medium text-gray-600 dark:text-gray-400">{titulo}</div>
      <div className="mono mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50">{valor}</div>
      <div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{nota}</div>
    </div>
  );
}

const chip = 'inline-flex items-center gap-1.5 rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 ring-1 ring-inset ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20';

function Biblioteca() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} derecha={<div id="authAccessSlot" className="flex items-center gap-2"></div>} />
      <Cabecera
        ancho={ANCHO}
        titulo="Biblioteca técnica"
        subtitulo="Conceptos, glosario, máquinas y fallas para la ruta de monitoreo"
        insignias={<><span className={insigniaNeutra}>Vibraciones · termografía</span><span className={insigniaNeutra}>MONCON</span></>}
        acciones={<>
          <Button type="button" data-goto="sim" variant="primary"><Ico n="fa-wave-square" className="mr-2" /><span>Simulador</span></Button>
          <Button type="button" data-goto="catalog" variant="secondary"><Ico n="fa-book-open" className="mr-2" /><span>Catálogo</span></Button>
        </>}
      />

      <main id="trMain" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Card className="p-6 lg:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="text-xs font-medium text-blue-700 dark:text-blue-400">Conocimiento técnico aplicado</div>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-gray-900 sm:text-2xl dark:text-gray-50">
                Entiende la firma antes de<br className="hidden sm:block" /> decidir la intervención.
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600 dark:text-gray-400">
                Conceptos, glosario, guía por máquina y buscador de fallas para la ruta de monitoreo.
                Incluye simulador de espectros, órbitas y catálogo de fallas típicas y atípicas.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className={chip}><Ico n="fa-certificate" className="text-[10px]" /> ISO 20816-3</span>
                <span className={chip}><Ico n="fa-chart-line" className="text-[10px]" /> FFT + envolvente</span>
                <span className={chip}><Ico n="fa-temperature-half" className="text-[10px]" /> Termografía</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
              <Cifra titulo="Conceptos" valor="14" nota="por nivel de lectura" />
              <Cifra titulo="Glosario" valor="36" nota="términos simples" />
              <Cifra titulo="Catálogo" valor="14" nota="fallas con simulación" />
            </div>
          </div>
        </Card>

        <nav id="tabs" className="tr-pestanas-bib flex flex-wrap gap-1 rounded-lg border border-gray-200 bg-white p-1.5 shadow-xs dark:border-gray-900 dark:bg-[#090E1A]" aria-label="Secciones de la biblioteca">
          {PESTANAS.map(([k, ico, t], i) => (
            <button key={k} type="button" className={cx('tab-btn', i === 0 && 'active')} data-tab={k}>
              {ico ? <Ico n={ico} /> : null} {t}
            </button>
          ))}
        </nav>

        {/* Paneles que escriben los módulos (clases slate de siempre → .tr-legado los lleva a Tremor oscuro) */}
        <section id="tab-conceptos" className="tr-legado space-y-4"></section>
        <section id="tab-glosario" className="tr-legado hidden space-y-4"></section>
        <section id="tab-maquinas" className="tr-legado hidden space-y-4"></section>
        <section id="tab-componentes" className="tr-legado hidden space-y-4"></section>
        <section id="tab-docs" className="hidden space-y-4"><GuiaRapida /></section>
        <section id="tab-buscar" className="tr-legado hidden space-y-4"></section>
        <section id="tab-sim" className="tr-legado hidden space-y-4"><Simulador /></section>
        <section id="tab-catalog" className="tr-legado hidden space-y-4"><Catalogo /></section>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<Biblioteca />);
