// ============================================================================
// Órbitas de harneros (orbitas.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/orbitas.js (sin cambios) arma las filas de entrada
// (#orbEntradas), calcula carrera / ángulo / G, dibuja las tres órbitas en sus
// <canvas> (#orbGraficos), escribe resultados, diagnóstico e historial local y
// exporta CSV / PDF. Los id y la estructura de los campos son los de siempre.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, campo, campoSelect, desplazable, etiquetaChica, Ico, insigniaNeutra, Pie, thChica, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { Table, TableHead, TableHeaderCell, TableRoot, TableRow } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-7xl';
const etq = cx(etiquetaChica, 'space-y-1.5');
const num = cx(campo, 'mono');

function Orbitas() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Órbitas de harneros"
        subtitulo="Carrera, ángulo y G por punto; izquierda contra derecha y alimentación contra descarga"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
        acciones={<>
          <Button id="orbEjemplo" type="button" variant="secondary"><Ico n="fa-flask" className="mr-2" /><span>Ejemplo</span></Button>
          <Button id="orbGuardar" type="button" variant="secondary"><Ico n="fa-floppy-disk" className="mr-2" /><span>Anotar en historial</span></Button>
          <Button id="orbCsv" type="button" variant="secondary"><Ico n="fa-download" className="mr-2" /><span>CSV</span></Button>
          <Button id="orbPdf" type="button" variant="primary"><Ico n="fa-file-pdf" regular className="mr-2" /><span>PDF</span></Button>
        </>}
      />

      <main id="trMain" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Card className="space-y-4 p-5" aria-labelledby="orbDatosTitulo" role="region">
          <TituloTarjeta id="orbDatosTitulo" icono="fa-pen-to-square" titulo="Datos de la medición"
            descripcion="X horizontal en el sentido del flujo, Y vertical. La fase es de Y respecto de X y debe venir de una medición simultánea de ambos ejes (sensor triaxial o dos canales). Deja en blanco los puntos que no mediste." />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <label className={etq}><span>Equipo</span>
              <input id="orbEquipo" className={cx(num, 'uppercase')} list="orbEquipos" placeholder="MH2709" autoComplete="off" />
              <datalist id="orbEquipos"></datalist>
            </label>
            <label className={etq}><span>Fecha</span>
              <input id="orbFecha" type="date" className={campo} />
            </label>
            <label className={etq}><span>Velocidad</span>
              <input id="orbVel" type="number" step="any" min="0" className={num} defaultValue="960" />
            </label>
            <label className={etq}><span>Unidad de velocidad</span>
              <select id="orbVelUnidad" className={campoSelect} defaultValue="rpm"><option value="rpm">RPM</option><option value="hz">Hz</option></select>
            </label>
            <label className={cx(etq, 'md:col-span-2')}><span>Unidad de las amplitudes X e Y</span>
              <select id="orbUnidad" className={campoSelect}></select>
            </label>
          </div>
          {/* Filas de entrada: las escribe js/orbitas.js (inputs .orb-input con data-ex / data-lado / data-campo) */}
          <TableRoot {...desplazable('Valores por punto')}>
            <Table className="tr-tabla text-xs">
              <TableHead>
                <TableRow>
                  <TableHeaderCell scope="col" className={thChica}>Punto</TableHeaderCell>
                  <TableHeaderCell scope="col" className={thChica}>X</TableHeaderCell>
                  <TableHeaderCell scope="col" className={thChica}>Y</TableHeaderCell>
                  <TableHeaderCell scope="col" className={thChica}>Fase Y-X (°)</TableHeaderCell>
                </TableRow>
              </TableHead>
              <tbody id="orbEntradas"></tbody>
            </Table>
          </TableRoot>
          <details className="tr-detalle rounded-md border border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-gray-900/50">
            <summary className="cursor-pointer select-none text-xs font-medium text-blue-700 dark:text-blue-400"><Ico n="fa-sliders" className="mr-1.5" />Tolerancias para las alertas (orientativas; manda el fabricante del harnero)</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className={etq}><span>Carrera entre lados (%)</span><input id="tolCarrera" type="number" step="any" className={num} /></label>
              <label className={etq}><span>Ángulo entre lados (°)</span><input id="tolAngulo" type="number" step="any" className={num} /></label>
              <label className={etq}><span>G entre lados (%)</span><input id="tolG" type="number" step="any" className={num} /></label>
              <label className={etq}><span>Eje menor/mayor lineal &lt;</span><input id="tolLineal" type="number" step="any" className={num} /></label>
            </div>
          </details>
        </Card>

        <Card className="space-y-4 p-5" aria-labelledby="orbGraficosTitulo" role="region">
          <TituloTarjeta
            id="orbGraficosTitulo"
            icono="fa-circle-notch"
            titulo={<>Órbitas <span className="orb-izq">● izquierda</span> · <span className="orb-der">● derecha</span></>}
            derecha={<>
              <label className="flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">Ver
                <select id="orbMagnitud" className={cx(campoSelect, 'w-auto py-1.5 text-xs sm:text-xs')} defaultValue="desp">
                  <option value="desp">Desplazamiento (mm)</option><option value="vel">Velocidad (mm/s)</option><option value="acel">Aceleración (g)</option>
                </select>
              </label>
              <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-gray-700 dark:text-gray-300"><input id="orbEjes" type="checkbox" className="tr-check" defaultChecked /> Ejes mayor y menor</label>
            </>}
          />
          {/* Lienzos: los crea y dibuja js/orbitas.js (mismo dibujo de siempre) */}
          <div id="orbGraficos" className="tr-legado grid grid-cols-1 gap-4 md:grid-cols-3"></div>
        </Card>

        <Card className="space-y-4 p-5" aria-labelledby="orbResTitulo" role="region">
          <TituloTarjeta id="orbResTitulo" icono="fa-table" titulo="Resultados por punto" />
          <TableRoot {...desplazable('Resultados por punto')}><table className="tr-tabla w-full text-xs" id="orbResultados"></table></TableRoot>
          <div>
            <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-50">Diagnóstico</h3>
            <div role="status"><ul id="orbAlertas" className="tr-legado mt-2 space-y-1 text-xs"></ul></div>
          </div>
        </Card>

        <Card className="space-y-3 p-5" aria-labelledby="orbHistTitulo" role="region">
          <TituloTarjeta id="orbHistTitulo" icono="fa-clock-rotate-left" titulo="Mediciones guardadas en este equipo (navegador)" />
          <div id="orbHistorial" className="tr-legado text-xs"></div>
        </Card>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<Orbitas />);
