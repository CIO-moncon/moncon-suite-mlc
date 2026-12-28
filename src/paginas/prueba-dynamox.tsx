// ============================================================================
// Prueba Dynamox (dynamox-prueba.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/dynamox-prueba.js (sin cambios) lee el chart.csv, revisa
// paso a paso (#dpPasos), asocia punto y métrica, dibuja la tendencia en el
// lienzo #dpGrafico y arma la tabla de lo que se guardaría. No escribe en
// la base: «Comparar» solo lee.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, campo, campoSelect, desplazable, etiquetaChica, Ico, insigniaNeutra, Pie, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button, buttonVariants } from '../components/tremor/Button';
import { TableRoot } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-7xl';
const etq = cx(etiquetaChica, 'space-y-1.5');

function PruebaDynamox() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} href="./importar.html" texto="Volver a Importar" />
      <Cabecera
        ancho={ANCHO}
        titulo="Prueba Dynamox"
        subtitulo="Revisa un chart.csv de Dynamox de punta a punta antes de subirlo"
        insignias={<span className={insigniaNeutra}>Sin escribir en la base</span>}
        acciones={<>
          <Button id="dpEjemplo" type="button" variant="secondary"><Ico n="fa-flask" className="mr-2" /><span>Ejemplo real MH3304</span></Button>
          <label htmlFor="dpArchivo" className={cx(buttonVariants({ variant: 'primary' }), 'cursor-pointer')}><Ico n="fa-file-csv" className="mr-2" /><span>Abrir CSV</span></label>
          <input id="dpArchivo" type="file" accept=".csv" className="sr-only" />
        </>}
      />

      <main id="trMain" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Card className="space-y-3 p-5" aria-labelledby="dpPasosTitulo" role="region">
          <TituloTarjeta id="dpPasosTitulo" icono="fa-list-check" titulo="Chequeo paso a paso" />
          <div role="status" aria-live="polite">
            <ol id="dpPasos" className="tr-legado space-y-1.5 text-xs text-gray-700 dark:text-gray-300">
              <li className="text-gray-600 dark:text-gray-400">Abre un CSV bajado de Dynamox o usa el ejemplo real.</li>
            </ol>
          </div>
        </Card>

        <Card className="space-y-4 p-5" aria-labelledby="dpAsocTitulo" role="region">
          <TituloTarjeta id="dpAsocTitulo" icono="fa-location-crosshairs" titulo="Punto y métrica" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <label className={cx(etq, 'md:col-span-2')}><span>Punto Dynamox del inventario</span>
              <input id="dpSensor" className={campo} list="dpSensores" placeholder="Escribe el MH o el punto" autoComplete="off" />
              <datalist id="dpSensores"></datalist>
            </label>
            <label className={etq}><span>Métrica</span>
              <select id="dpMetrica" className={campoSelect}></select>
            </label>
            <label className={etq}><span>Línea de alerta (opcional)</span>
              <input id="dpAlerta" type="number" step="any" className={cx(campo, 'mono')} placeholder="ej. 240" />
            </label>
          </div>
          <p id="dpInventario" className="text-xs text-gray-600 dark:text-gray-400"></p>
        </Card>

        <Card className="space-y-3 p-5" aria-labelledby="dpGrafTitulo" role="region">
          <TituloTarjeta
            id="dpGrafTitulo"
            icono="fa-chart-line"
            titulo={<>Tendencia diaria (máximo por eje) <span className="dp-eje-x">● X horizontal</span> · <span className="dp-eje-y">● Y axial</span> · <span className="dp-eje-z">● Z vertical</span></>}
          />
          {/* Lienzo: lo dibuja js/dynamox-prueba.js (mismo dibujo de siempre) */}
          <canvas id="dpGrafico" className="dp-canvas" width="1200" height="280" role="img" aria-label="Tendencia diaria por eje"></canvas>
        </Card>

        <Card className="space-y-3 p-5" aria-labelledby="dpTablaTitulo" role="region">
          <TituloTarjeta
            id="dpTablaTitulo"
            icono="fa-table"
            titulo="Lo que se guardaría"
            derecha={<>
              <Button id="dpComparar" type="button" variant="secondary" disabled>Comparar con la base (solo lectura)</Button>
              <Button id="dpDescargar" type="button" variant="primary" disabled><Ico n="fa-download" className="mr-2" /><span>Descargar CSV con nombre listo</span></Button>
            </>}
          />
          <p id="dpComparacion" className="text-xs text-gray-700 dark:text-gray-300" role="status" aria-live="polite"></p>
          <TableRoot {...desplazable('Lo que se guardaría')}><table className="tr-tabla w-full text-xs" id="dpTabla"></table></TableRoot>
        </Card>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<PruebaDynamox />);
