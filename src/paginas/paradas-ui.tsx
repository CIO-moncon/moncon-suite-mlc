// ============================================================================
// Paradas de planta y puesta en marcha (paradas.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/paradas.js (sin cambios) arma la lista maestra de alcance
// (hallazgos + RUL ≤ 30 d + SAP) con su prioridad P1/P2/P3, los KPI, los filtros,
// las ventanas de parada, la certificación post-partida As-Found → As-Left y el
// registro de detenciones (moncon_paradas_v1) con su confiabilidad por equipo;
// escribe en los mismos id y abre/cierra los dos diálogos con la clase hidden.
// Nueva ventana y las acciones de la tabla conservan data-roles / data-write-action
// / data-mandante-hide (solo lectura y Vista Mandante).
// ============================================================================
import { montarPagina } from '../ui/montar';
import { BotonCerrar, Cabecera, campo, campoSelect, desplazable, Ico, insigniaNeutra, Modal, Pie, thChica, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { Table, TableHead, TableHeaderCell, TableRoot, TableRow } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-7xl';
const etq = 'mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300';
const chico = cx(campo, 'py-1.5 text-xs sm:text-xs');
const selChico = cx(campoSelect, 'py-1.5 text-xs sm:text-xs');
const botonChico = 'py-1.5 text-xs';

function Kpi({ titulo, id, nota, notaId, valorClase, tono }: { titulo: string; id: string; nota: string; notaId?: string; valorClase?: string; tono?: 'critico' }) {
  return (
    <Card className={cx('p-4', tono === 'critico' && 'tr-kpi-critico')}>
      <div className={cx('text-xs font-medium', tono === 'critico' ? 'text-red-700 dark:text-red-400' : 'text-gray-600 dark:text-gray-400')}>{titulo}</div>
      <div id={id} className={cx('mono mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50', valorClase)}>—</div>
      <div id={notaId} className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{nota}</div>
    </Card>
  );
}

const th = (t: string, extra?: string) => <TableHeaderCell scope="col" className={cx(thChica, extra)}>{t}</TableHeaderCell>;

function Paradas() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Paradas de Planta y Puesta en Marcha"
        subtitulo="Lista maestra de alcance MONCON · Priorización P1/P2/P3 · Certificación As-Found → As-Left ISO 20816"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
        acciones={<>
          <Button id="btnNuevaVentana" type="button" variant="secondary" data-roles="administrador,analista" data-write-action="1" data-mandante-hide="1"><Ico n="fa-plus" className="mr-2" /><span>Nueva ventana</span></Button>
          <Button id="btnParadaPdf" type="button" variant="primary"><Ico n="fa-file-pdf" className="mr-2" /><span>Lista Maestra PDF</span></Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores de la parada">
          <Kpi titulo="Alcance total" id="kpiParadaTotal" nota="Hallazgos + RUL ≤ 30d + SAP" />
          <Kpi titulo="Prioridad P1 (Crítica)" id="kpiParadaP1" nota="Parada obligatoria / riesgo alto" valorClase="text-red-700 dark:text-red-400" tono="critico" />
          <Kpi titulo="Certificados post-partida" id="kpiParadaCert" nota="Pendientes de verificación" notaId="kpiParadaCertSub" valorClase="text-blue-700 dark:text-blue-400" />
          <Kpi titulo="Conformidad Zona A/B" id="kpiParadaConformidad" nota="Post-intervención ISO 20816" valorClase="text-emerald-700 dark:text-emerald-400" />
        </section>

        <Card className="p-4" aria-label="Filtros" role="region">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="paradaVentanaSelect" className={etq}>Ventana de parada</label>
              <select id="paradaVentanaSelect" className={selChico}><option value="TODAS">Todas las ventanas</option></select>
            </div>
            <div>
              <label htmlFor="paradaSearch" className={etq}>Buscar equipo / falla</label>
              <input id="paradaSearch" type="text" placeholder="Ej. MH2709, rodamiento, A2…" className={chico} />
            </div>
            <div>
              <label htmlFor="paradaAreaFilter" className={etq}>Área</label>
              <select id="paradaAreaFilter" className={selChico}><option value="TODAS">Todas las áreas</option></select>
            </div>
            <div>
              <label htmlFor="paradaPrioFilter" className={etq}>Prioridad riesgo</label>
              <select id="paradaPrioFilter" className={selChico}>
                <option value="TODAS">Todas (P1/P2/P3)</option>
                <option value="P1">P1 · Inmediata</option>
                <option value="P2">P2 · Próxima parada</option>
                <option value="P3">P3 · Programada</option>
              </select>
            </div>
            <div>
              <label htmlFor="paradaCertFilter" className={etq}>Certificación post-partida</label>
              <select id="paradaCertFilter" className={selChico}>
                <option value="TODOS">Todos</option>
                <option value="PENDIENTE">Pendiente</option>
                <option value="CONFORME_AB">Conforme (Zona A/B)</option>
                <option value="OBSERVADO_CD">Observado (Zona C/D)</option>
              </select>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden p-0" aria-labelledby="paradaListaTitulo" role="region">
          <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
            <TituloTarjeta id="paradaListaTitulo" icono="fa-calendar-check" titulo="Lista maestra de alcance MONCON"
              derecha={<span id="paradaTablaCount" className={cx(insigniaNeutra, 'tabular-nums')}>0 ítems</span>} />
          </div>
          <TableRoot {...desplazable('Lista maestra de alcance')}>
            <Table className="tr-tabla text-xs">
              <TableHead>
                <TableRow>
                  {th('Prioridad')}{th('Equipo')}{th('Área')}{th('Modo de falla / Alcance')}{th('SAP / RUL')}{th('Ventana')}{th('Certificación (As-Found → As-Left)')}
                  <TableHeaderCell scope="col" className={cx(thChica, 'text-right')} data-mandante-hide="1">Acciones</TableHeaderCell>
                </TableRow>
              </TableHead>
              <tbody id="paradaTableBody"></tbody>
            </Table>
          </TableRoot>
        </Card>

        <Card className="overflow-hidden p-0" aria-labelledby="detTitulo" role="region">
          <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
            <TituloTarjeta id="detTitulo" icono="fa-triangle-exclamation" titulo="Detenciones de planta · últimos 90 días"
              derecha={<Button id="detNuevaBtn" type="button" variant="primary" data-mandante-hide="1" className={botonChico}><Ico n="fa-plus" className="mr-2" /><span>Registrar detención</span></Button>} />
          </div>
          <div className="grid grid-cols-2 gap-3 p-5 lg:grid-cols-4">
            <div><div className="text-xs font-medium text-gray-600 dark:text-gray-400">Imprevistas</div><div id="kpiDetImprevistas" className="mono mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50">—</div><div id="kpiDetImprevistasSub" className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">de las detenciones</div></div>
            <div><div className="text-xs font-medium text-gray-600 dark:text-gray-400">Tasa fallas catastróficas</div><div id="kpiDetUf" className="mono mt-1 text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400">—</div><div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Catastróficas / imprevistas × 100</div></div>
            <div><div className="text-xs font-medium text-gray-600 dark:text-gray-400">Sin alerta previa</div><div id="kpiDetSinAviso" className="mono mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50">—</div><div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Imprevistas sin hallazgo abierto antes</div></div>
            <div><div className="text-xs font-medium text-gray-600 dark:text-gray-400">Horas perdidas</div><div id="kpiDetHoras" className="mono mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50">—</div><div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Por detenciones imprevistas</div></div>
          </div>
          <div id="detConfiabilidad" className="hidden space-y-2 px-5 pb-5">
            <p id="detConfPlanta" className="tr-legado text-xs text-gray-900 dark:text-gray-50"></p>
            <TableRoot {...desplazable('Confiabilidad por equipo')}>
              <Table className="tr-tabla text-xs">
                <caption className="caption-top pb-1 text-left text-xs font-medium text-gray-600 dark:text-gray-400">Confiabilidad por equipo (fallas imprevistas)</caption>
                <TableHead><TableRow>{th('Equipo')}{th('Fallas')}{th('MTBF')}{th('MTTR')}{th('Disponibilidad')}{th('Weibull β')}{th('Patrón')}</TableRow></TableHead>
                <tbody id="detConfBody"></tbody>
              </Table>
            </TableRoot>
            <p className="text-xs text-gray-600 dark:text-gray-400">Weibull necesita al menos 3 fallas del mismo equipo. Cálculo con @opexcg/reliability (Apache-2.0).</p>
          </div>
          <TableRoot {...desplazable('Detenciones de planta')}>
            <Table className="tr-tabla text-xs">
              <TableHead><TableRow>{th('Fecha')}{th('Equipo')}{th('Tipo')}{th('Horas')}{th('Alerta previa')}{th('Nota')}</TableRow></TableHead>
              <tbody id="detTableBody"></tbody>
            </Table>
          </TableRoot>
        </Card>
      </main>

      <Pie ancho={ANCHO} />

      {/* Registrar detención: js/paradas.js alterna la clase hidden */}
      <Modal
        id="detModal"
        tituloId="detModalTitulo"
        titulo="Registrar detención"
        cerrar={<BotonCerrar id="detCerrarBtn" />}
        pie={<Button id="detGuardarBtn" type="button" variant="primary" className={botonChico}>Guardar</Button>}
      >
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="detFecha" className={etq}>Fecha</label><input id="detFecha" type="date" className={chico} /></div>
          <div><label htmlFor="detHora" className={etq}>Hora de inicio <span className="font-normal">(opcional)</span></label><input id="detHora" type="time" step="60" className={cx(chico, 'mono')} /></div>
          <div><label htmlFor="detMh" className={etq}>Equipo (MH)</label><input id="detMh" type="text" placeholder="MH2705" className={cx(chico, 'mono uppercase')} /></div>
          <div><label htmlFor="detTipo" className={etq}>Tipo</label><select id="detTipo" className={selChico}><option value="IMPREVISTA">Imprevista (falla)</option><option value="PLANIFICADA">Planificada</option></select></div>
          <div><label htmlFor="detHoras" className={etq}>Horas detenida</label><input id="detHoras" type="number" min="0" step="0.5" className={cx(chico, 'mono')} /></div>
        </div>
        <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-gray-700 dark:text-gray-300"><input id="detCatastrofica" type="checkbox" className="tr-check" /> Falla catastrófica (daño mayor o colapso del componente)</label>
        <div><label htmlFor="detNota" className={etq}>Nota</label><textarea id="detNota" rows={2} placeholder="Ej. Rodamiento LA colapsado, cambio de motor." className={chico}></textarea></div>
        <p className="text-xs text-gray-600 dark:text-gray-400">La alerta previa se calcula sola: revisa si el equipo tenía un hallazgo abierto antes de esa fecha.</p>
      </Modal>

      {/* Certificación post-partida: js/paradas.js alterna la clase hidden */}
      <Modal
        id="certificarModal"
        tituloId="certTitulo"
        titulo={<><Ico n="fa-circle-check" className="mr-2 text-emerald-600 dark:text-emerald-400" />Certificación Post-Partida</>}
        cerrar={<BotonCerrar id="certCerrarBtn" />}
        pie={<>
          <Button id="certCancelarBtn" type="button" variant="secondary" className={botonChico}>Cancelar</Button>
          <Button id="certGuardarBtn" type="button" variant="primary" className={botonChico}>Guardar certificación</Button>
        </>}
      >
        <p id="certSubtitle" className="text-xs text-gray-600 dark:text-gray-400"></p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label htmlFor="certAsFound" className={etq}>As-Found (antes)</label><input id="certAsFound" type="text" placeholder="Ej. 11.2 mm/s" className={cx(chico, 'mono')} /></div>
          <div><label htmlFor="certAsLeft" className={etq}>As-Left (después)</label><input id="certAsLeft" type="text" placeholder="Ej. 1.7 mm/s" className={cx(chico, 'mono')} /></div>
          <div>
            <label htmlFor="certZonaIso" className={etq}>Zona ISO 20816</label>
            <select id="certZonaIso" className={selChico}>
              <option value="A">Zona A (Excelente)</option>
              <option value="B">Zona B (Aceptable)</option>
              <option value="C">Zona C (Alerta)</option>
              <option value="D">Zona D (Crítico)</option>
            </select>
          </div>
          <div>
            <label htmlFor="certEstado" className={etq}>Resultado</label>
            <select id="certEstado" className={selChico}>
              <option value="CONFORME_AB">Conforme (Zona A/B)</option>
              <option value="OBSERVADO_CD">Observado (Zona C/D)</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="certNota" className={etq}>Observación técnica post-partida</label>
          <textarea id="certNota" rows={2} placeholder="Ej. Equipo alineado y operando normal a plena carga." className={chico}></textarea>
        </div>
      </Modal>
    </>
  );
}

montarPagina(<Paradas />);
