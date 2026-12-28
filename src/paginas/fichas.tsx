// ============================================================================
// Fichas técnicas de equipos (fichas-equipo.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/fichas-equipo.js (sin cambios) abre la ficha del MH,
// muestra #fichaCuerpo, sube y lee fotos de placa, llena los campos (data-campo),
// arma la tabla de rodamientos, los documentos y los umbrales ISO del equipo
// (solo Administrador, con confirmación y auditoría) y guarda la ficha.
// ============================================================================
import { montarPagina } from '../ui/montar';
import { Cabecera, campo, desplazable, Ico, insigniaNeutra, Pie, thChica, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button, buttonVariants } from '../components/tremor/Button';
import { Table, TableHead, TableHeaderCell, TableRoot, TableRow } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-7xl';
const etq = 'mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300';
const chico = cx(campo, 'py-1.5 text-xs sm:text-xs');
const botonChico = 'py-1.5 text-xs';

/** Campo de placa (data-campo: js/fichas-equipo.js lo llena con la lectura de la foto y lo marca). */
function CampoPlaca({ id, etiqueta, ph = '', num = false }: { id: string; etiqueta: string; ph?: string; num?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className={etq}>{etiqueta}</label>
      <input id={id} type={num ? 'number' : 'text'} step={num ? 'any' : undefined} placeholder={ph} className={cx(chico, num && 'mono')} data-campo="1" />
    </div>
  );
}

function Fichas() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Fichas técnicas de equipos"
        subtitulo="Placas, rodamientos y documentos por equipo"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <Card className="space-y-3 p-5">
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_auto]">
            <div>
              <label htmlFor="fichaMh" className={etq}>Equipo (MH)</label>
              <input id="fichaMh" list="fichaMhLista" type="text" autoComplete="off" placeholder="Ej. MH2705" className={cx(campo, 'mono uppercase')} />
              <datalist id="fichaMhLista"></datalist>
            </div>
            <Button id="fichaAbrirBtn" type="button" variant="primary"><Ico n="fa-folder-open" className="mr-2" /><span>Abrir ficha</span></Button>
            <span id="fichaConteo" className={cx(insigniaNeutra, 'justify-center tabular-nums')}>— equipos con ficha</span>
          </div>
          <p id="fichaEquipoInfo" className="text-xs text-gray-600 dark:text-gray-400" aria-live="polite">Elige un equipo para ver o crear su ficha.</p>
        </Card>

        <div id="fichaCuerpo" className="hidden space-y-5">
          <Card className="space-y-3 p-5" aria-labelledby="fotosTitulo" role="region">
            <TituloTarjeta
              id="fotosTitulo"
              icono="fa-camera"
              titulo="Fotos de placas"
              descripcion={'La foto queda guardada en la ficha. Con "Leer placa" se llenan solos los datos que se reconozcan; revísalos antes de guardar.'}
              derecha={<>
                <label htmlFor="fichaFotoInput" data-mandante-hide="1" className={cx(buttonVariants({ variant: 'secondary' }), botonChico, 'cursor-pointer')}><Ico n="fa-upload" className="mr-2" /><span>Subir foto de placa</span></label>
                <input id="fichaFotoInput" type="file" accept="image/*" capture="environment" className="sr-only" />
              </>}
            />
            <div id="fichaFotos" className="tr-legado grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"></div>
            <p id="fichaOcrEstado" className="text-xs text-gray-600 dark:text-gray-400" aria-live="polite"></p>
          </Card>

          <Card className="p-5">
            <label htmlFor="fDescripcion" className={etq}>Descripción del equipo</label>
            <input id="fDescripcion" type="text" placeholder="Ej. Correa transportadora CV-05, accionamiento principal" className={chico} />
          </Card>

          <Card className="space-y-4 p-5" aria-labelledby="motorTitulo" role="region">
            <TituloTarjeta id="motorTitulo" icono="fa-gear" titulo="Placa del motor" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <CampoPlaca id="mMarca" etiqueta="Marca" ph="WEG" />
              <CampoPlaca id="mModelo" etiqueta="Modelo" ph="W22" />
              <CampoPlaca id="mPotenciaKw" etiqueta="Potencia kW" ph="150" num />
              <CampoPlaca id="mRpm" etiqueta="RPM" ph="1485" num />
              <CampoPlaca id="mVoltaje" etiqueta="Voltaje" ph="380/660 V" />
              <CampoPlaca id="mCorriente" etiqueta="Corriente" ph="275/159 A" />
              <CampoPlaca id="mFrecuenciaHz" etiqueta="Hz" ph="50" num />
              <CampoPlaca id="mFrame" etiqueta="Frame" ph="315S/M" />
              <CampoPlaca id="mSerie" etiqueta="N° serie" />
            </div>
          </Card>

          <Card className="space-y-4 p-5" aria-labelledby="redTitulo" role="region">
            <TituloTarjeta id="redTitulo" icono="fa-gears" titulo="Reductor o transmisión" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <CampoPlaca id="rMarca" etiqueta="Marca" ph="Falk" />
              <CampoPlaca id="rModelo" etiqueta="Modelo" />
              <CampoPlaca id="rRazon" etiqueta="Razón (i)" ph="25.1" num />
              <CampoPlaca id="rRpmSalida" etiqueta="RPM salida" num />
              <CampoPlaca id="rAceite" etiqueta="Aceite" ph="ISO VG 320" />
              <CampoPlaca id="rLitros" etiqueta="Litros" num />
              <CampoPlaca id="rSerie" etiqueta="N° serie" />
            </div>
          </Card>

          <Card className="overflow-hidden p-0" aria-labelledby="rodTitulo" role="region">
            <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
              <TituloTarjeta
                id="rodTitulo"
                icono="fa-circle-dot"
                titulo="Rodamientos por punto"
                derecha={<Button id="rodAgregarBtn" type="button" variant="secondary" data-mandante-hide="1" className={botonChico}><Ico n="fa-plus" className="mr-2" /><span>Agregar rodamiento</span></Button>}
              />
            </div>
            {/* Filas: las escribe js/fichas-equipo.js (inputs por punto y frecuencias NTN) */}
            <TableRoot {...desplazable('Rodamientos por punto')}>
              <Table className="tr-tabla border-b-0 text-xs">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell className={thChica}>Punto</TableHeaderCell>
                    <TableHeaderCell className={thChica}>Código</TableHeaderCell>
                    <TableHeaderCell className={thChica}>RPM</TableHeaderCell>
                    <TableHeaderCell className={thChica}>Frecuencias de falla (Hz)</TableHeaderCell>
                    <TableHeaderCell className={thChica}>Nota</TableHeaderCell>
                    <TableHeaderCell className={thChica}><span className="sr-only">Quitar</span></TableHeaderCell>
                  </TableRow>
                </TableHead>
                <tbody id="rodBody"></tbody>
              </Table>
            </TableRoot>
            <p className="border-t border-gray-200 px-5 py-3 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-400">Frecuencias calculadas con la base de rodamientos NTN de la Biblioteca. Si la RPM del punto va vacía, usa la del motor.</p>
          </Card>

          {/* Umbrales ISO propios del equipo (activos_criticos/{MH}/limitesIsoEquipo): solo Administrador, con confirmación y auditoría */}
          <Card id="limEquipoSeccion" className="space-y-4 p-5" aria-labelledby="limTitulo" role="region">
            <TituloTarjeta id="limTitulo" icono="fa-sliders" titulo="Umbrales de vibración del equipo (ISO 20816)" />
            <p id="limEquipoEstado" className="text-xs text-gray-600 dark:text-gray-400" aria-live="polite"></p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div><label htmlFor="limBc" className={etq}>B/C (mm/s)</label><input id="limBc" type="number" step="0.01" min="0" inputMode="decimal" className={cx(chico, 'mono')} /></div>
              <div><label htmlFor="limCd" className={etq}>C/D (mm/s)</label><input id="limCd" type="number" step="0.01" min="0" inputMode="decimal" className={cx(chico, 'mono')} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button id="limGuardarBtn" type="button" variant="primary" data-mandante-hide="1" className={botonChico}><Ico n="fa-floppy-disk" className="mr-2" /><span>Guardar umbrales</span></Button>
              <Button id="limQuitarBtn" type="button" variant="secondary" data-mandante-hide="1" className={botonChico}><Ico n="fa-rotate-left" className="mr-2" /><span>Volver a la norma</span></Button>
            </div>
            <p className="text-xs leading-5 text-gray-600 dark:text-gray-400">Solo un Administrador puede cambiarlos; se pide confirmación y el cambio queda en la auditoría. Mandan sobre el grupo y el soporte ISO en el Centro 360°, el dictamen, el RUL y el análisis nocturno. Sin umbrales propios se usa la norma.</p>
          </Card>

          <Card className="space-y-3 p-5" aria-labelledby="docTitulo" role="region">
            <TituloTarjeta
              id="docTitulo"
              icono="fa-file-pdf"
              titulo="Documentos (data sheet, manual, plano)"
              derecha={<>
                <label htmlFor="fichaDocInput" data-mandante-hide="1" className={cx(buttonVariants({ variant: 'secondary' }), botonChico, 'cursor-pointer')}><Ico n="fa-upload" className="mr-2" /><span>Subir PDF</span></label>
                <input id="fichaDocInput" type="file" accept="application/pdf" className="sr-only" />
              </>}
            />
            <ul id="fichaDocs" className="tr-legado space-y-1.5 text-xs"></ul>
          </Card>

          <Card className="space-y-3 p-5">
            <div>
              <label htmlFor="fNotas" className={etq}>Notas</label>
              <textarea id="fNotas" rows={3} placeholder="Acoplamiento, lubricante, historial relevante…" className={cx(chico, 'leading-relaxed')}></textarea>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p id="fichaActualizado" className="text-xs text-gray-600 dark:text-gray-400"></p>
              <Button id="fichaGuardarBtn" type="button" variant="primary" data-mandante-hide="1"><Ico n="fa-floppy-disk" className="mr-2" /><span>Guardar ficha</span></Button>
            </div>
          </Card>
        </div>
      </main>

      <Pie ancho={ANCHO} />
    </>
  );
}

montarPagina(<Fichas />);
