// ============================================================================
// Seguimientos de condición (seguimientos.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/seguimientos.js lee y escribe
// moncon_fichas_equipo_v1/seguimientos/{MH}/{segId} (js/seguimientos-core.js),
// dibuja la lista, el detalle del equipo (controles, línea de tiempo, historial),
// las sugerencias y abre/cierra los diálogos alternando la clase hidden.
// Los botones que escriben llevan data-roles / data-write-action (solo lectura
// para el rol usuario).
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
const error = 'hidden rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200';
const ayuda = 'text-xs text-gray-600 dark:text-gray-400';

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
const Cancelar = ({ id }: { id: string }) => <Button id={id} type="button" variant="secondary" className={botonChico}>Cancelar</Button>;

function Seguimientos() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Seguimientos de condición"
        subtitulo="Un registro por seguimiento: puntos, frecuencia, controles y cada cambio con su motivo · cruce con la semana PMS y las OM SAP"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
        acciones={<>
          <Button id="segBtnNuevo" type="button" variant="primary" data-roles="administrador,analista" data-write-action="1"><Ico n="fa-plus" className="mr-2" /><span>Nuevo</span></Button>
          <Button id="segBtnWhatsapp" type="button" variant="secondary"><i aria-hidden="true" className="fa-brands fa-whatsapp mr-2" /><span>WhatsApp</span></Button>
          <Button id="segBtnPdf" type="button" variant="secondary"><Ico n="fa-file-pdf" className="mr-2" /><span>PDF</span></Button>
          <Button id="segBtnCsv" type="button" variant="secondary"><Ico n="fa-file-csv" className="mr-2" /><span>CSV</span></Button>
          <Button id="segBtnMigrar" type="button" variant="secondary" data-roles="administrador" data-write-action="1"><Ico n="fa-file-import" className="mr-2" /><span>Revisar migración</span></Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Indicadores de seguimientos">
          <Kpi titulo="Activos" id="segKpiActivos" nota="Abiertos, sin los pausados" notaId="segKpiActivosNota" />
          <Kpi titulo="Vencidos" id="segKpiVencidos" nota="Próximo control ya pasó" valorClase="text-red-700 dark:text-red-400" tono="critico" />
          <Kpi titulo="Esta semana PMS" id="segKpiSemana" nota="Controles de la semana" notaId="segKpiSemanaNota" />
          <Kpi titulo="Acortados en 30 días" id="segKpiAcortados" nota="Frecuencia bajada con motivo" valorClase="text-amber-700 dark:text-amber-400" />
          <Kpi titulo="Cerrados este mes" id="segKpiCerrados" nota="Con resultado y motivo" valorClase="text-emerald-700 dark:text-emerald-400" />
        </section>

        <Card className="p-4" aria-label="Filtros" role="region">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <div className="col-span-2 lg:col-span-2">
              <label htmlFor="segBuscar" className={etq}>Buscar equipo / título</label>
              <input id="segBuscar" type="search" placeholder="Ej. MH2704, rodamiento…" className={chico} />
            </div>
            <div>
              <label htmlFor="segFiltroArea" className={etq}>Área</label>
              <select id="segFiltroArea" className={selChico}><option value="">Todas</option></select>
            </div>
            <div>
              <label htmlFor="segFiltroOrigen" className={etq}>Origen</label>
              <select id="segFiltroOrigen" className={selChico}><option value="">Todos</option></select>
            </div>
            <div>
              <label htmlFor="segFiltroEstado" className={etq}>Estado</label>
              <select id="segFiltroEstado" className={selChico}>
                <option value="ABIERTOS">Abiertos</option>
                <option value="ACTIVO">Activos</option>
                <option value="VENCIDO">Vencidos</option>
                <option value="PAUSADO">Pausados</option>
                <option value="CERRADO">Cerrados</option>
                <option value="TODOS">Todos</option>
              </select>
            </div>
            <div>
              <label htmlFor="segFiltroSemana" className={etq}>Semana PMS</label>
              <select id="segFiltroSemana" className={selChico}><option value="">Todas</option></select>
            </div>
            <label className="col-span-2 inline-flex cursor-pointer select-none items-center gap-2 text-xs text-gray-700 lg:col-span-6 dark:text-gray-300">
              <input id="segFiltroSinOm" type="checkbox" className="tr-check" /> Solo los que no tienen OM en su semana PMS
            </label>
          </div>
        </Card>

        <Card className="p-4" aria-labelledby="segSugTitulo" role="region">
          <TituloTarjeta id="segSugTitulo" icono="fa-lightbulb" titulo="Sugerencias"
            descripcion="Equipos con A1/A2 en Mediciones TAG, aceite en alerta o anomalía Dynamox que no tienen seguimiento abierto. No se crea nada solo."
            derecha={<Button id="segSugBtn" type="button" variant="secondary" className={botonChico}><Ico n="fa-magnifying-glass" className="mr-2" /><span>Buscar sugerencias</span></Button>} />
          <p id="segSugEstado" className={cx(ayuda, 'mt-2')} aria-live="polite"></p>
          <ul id="segSugLista" className="mt-2 space-y-2"></ul>
        </Card>

        <Card className="overflow-hidden p-0" aria-labelledby="segListaTitulo" role="region">
          <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
            <TituloTarjeta id="segListaTitulo" icono="fa-list-check" titulo="Seguimientos"
              derecha={<span id="segConteo" className={cx(insigniaNeutra, 'tabular-nums')}>0</span>} />
          </div>
          <ul id="segListaMovil" className="divide-y divide-gray-200 sm:hidden dark:divide-gray-800" aria-label="Seguimientos"></ul>
          <div className="hidden sm:block">
            <TableRoot {...desplazable('Tabla de seguimientos')}>
              <Table className="tr-tabla text-xs">
                <TableHead>
                  <TableRow>
                    {th('Equipo')}{th('Área')}{th('Título')}{th('Origen')}{th('Puntos')}{th('Frecuencia')}{th('Próximo control')}{th('Estado')}{th('OM de la semana')}
                  </TableRow>
                </TableHead>
                <tbody id="segTablaCuerpo"></tbody>
              </Table>
            </TableRoot>
          </div>
        </Card>

        <Card id="segDetalle" className="hidden space-y-4 p-4" aria-labelledby="segDetTitulo" role="region">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="segDetTitulo" className="text-base font-semibold text-gray-900 dark:text-gray-50">Equipo</h2>
              <p id="segDetSub" className={ayuda}></p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a id="segDet360" href="./centro-operaciones.html" className="text-xs font-medium text-blue-700 underline dark:text-blue-400">Centro 360°</a>
              <Button id="segDetNuevoBtn" type="button" variant="secondary" className={botonChico} data-roles="administrador,analista" data-write-action="1"><Ico n="fa-plus" className="mr-2" /><span>Seguimiento</span></Button>
              <Button id="segDetPdfBtn" type="button" variant="secondary" className={botonChico}><Ico n="fa-file-pdf" className="mr-2" /><span>PDF del equipo</span></Button>
              <BotonCerrar id="segDetCerrarBtn" />
            </div>
          </div>
          <div id="segDetActivos" className="space-y-3"></div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-50">Historial del equipo</h3>
            <div id="segDetHistorial" className="space-y-2"></div>
          </div>
        </Card>
      </main>

      <Pie ancho={ANCHO} />

      <Modal id="segModalNuevo" tituloId="segNuevoTitulo" titulo="Nuevo seguimiento" ancho="max-w-lg" cerrar={<BotonCerrar id="segNCerrarBtn" />}
        pie={<><Cancelar id="segNCancelar" /><Button id="segNGuardar" type="button" variant="primary" className={botonChico}>Guardar</Button></>}>
        <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="segNMh" className={etq}>Equipo (MH)</label><input id="segNMh" type="text" placeholder="MH2704" autoComplete="off" className={cx(chico, 'mono uppercase')} /></div>
            <div><label htmlFor="segNArea" className={etq}>Área</label><input id="segNArea" type="text" className={chico} /></div>
          </div>
          <div><label htmlFor="segNTitulo" className={etq}>Título corto (qué se sigue)</label><input id="segNTitulo" type="text" placeholder="Ej. Rodamiento LA motor" className={chico} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="segNOrigen" className={etq}>Origen</label><select id="segNOrigen" className={selChico}></select></div>
            <div><label htmlFor="segNSeveridad" className={etq}>Severidad <span className="font-normal">(opcional)</span></label>
              <select id="segNSeveridad" className={selChico}><option value="">—</option><option value="CRITICA">Crítica</option><option value="ALTA">Alta</option><option value="MEDIA">Media</option><option value="BAJA">Baja</option></select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="segNDetalle" className={etq}>Detalle del origen</label><input id="segNDetalle" type="text" placeholder="Ej. A1 · 7,8 mm/s H LA" className={chico} /></div>
            <div><label htmlFor="segNOm" className={etq}>OM / aviso <span className="font-normal">(opcional)</span></label><input id="segNOm" type="text" className={cx(chico, 'mono')} /></div>
          </div>
          <div><label htmlFor="segNMotivo" className={etq}>Motivo (por qué se abre)</label><textarea id="segNMotivo" rows={3} className={chico}></textarea></div>
          <fieldset>
            <legend className={etq}>Puntos en seguimiento</legend>
            <p id="segNPuntosFuente" className={ayuda}>Elige un equipo para ver sus puntos.</p>
            <div id="segNPuntos" className="mt-2 grid grid-cols-2 gap-1.5"></div>
            <div className="mt-2 flex gap-2">
              <label htmlFor="segNPuntoExtra" className="sr-only">Agregar punto</label>
              <input id="segNPuntoExtra" type="text" placeholder="Agregar punto (ej. M2A)" className={chico} />
              <Button id="segNPuntoAgregar" type="button" variant="secondary" className={botonChico}>Agregar</Button>
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="segNFrecuencia" className={etq}>Frecuencia (días)</label><input id="segNFrecuencia" type="number" min="1" max="365" defaultValue="7" className={cx(chico, 'mono')} /></div>
            <div><label htmlFor="segNInicio" className={etq}>Primer control</label><input id="segNInicio" type="date" className={cx(chico, 'mono')} /></div>
          </div>
          <div id="segNFrecRapidas" className="flex flex-wrap gap-1.5" role="group" aria-label="Frecuencias rápidas"></div>
          <p id="segNError" role="alert" className={error}></p>
        </div>
      </Modal>

      <Modal id="segModalControl" tituloId="segCTitulo" titulo="Registrar control" ancho="max-w-lg" cerrar={<BotonCerrar id="segCCerrarBtn" />}
        pie={<><Cancelar id="segCCancelar" /><Button id="segCGuardar" type="button" variant="primary" className={botonChico}>Guardar control</Button></>}>
        <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
          <p id="segCSub" className={ayuda}></p>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="segCFecha" className={etq}>Fecha</label><input id="segCFecha" type="date" className={cx(chico, 'mono')} /></div>
            <div><label htmlFor="segCOm" className={etq}>OM <span className="font-normal">(opcional)</span></label><input id="segCOm" type="text" className={cx(chico, 'mono')} /></div>
          </div>
          <fieldset>
            <legend className={etq}>Valores por punto</legend>
            <div id="segCValores" className="space-y-2"></div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="segCTendencia" className={etq}>Tendencia</label>
              <select id="segCTendencia" className={selChico}><option value="">—</option><option value="MEJORA">Mejora</option><option value="ESTABLE">Estable</option><option value="EMPEORA">Empeora</option></select></div>
            <div><label htmlFor="segCDecision" className={etq}>Decisión</label>
              <select id="segCDecision" className={selChico}><option value="MANTENER">Mantener frecuencia</option><option value="ACORTAR">Acortar frecuencia</option><option value="EXTENDER">Extender frecuencia</option><option value="CERRAR">Cerrar seguimiento</option></select></div>
          </div>
          <div id="segCNuevaFrecWrap" className="hidden"><label htmlFor="segCNuevaFrec" className={etq}>Nueva frecuencia (días)</label><input id="segCNuevaFrec" type="number" min="1" max="365" className={cx(chico, 'mono')} /></div>
          <div id="segCMotivoWrap" className="hidden space-y-2">
            <div><label htmlFor="segCMotivo" className={etq}>Motivo / resultado</label><select id="segCMotivo" className={selChico}></select></div>
            <div><label htmlFor="segCMotivoTexto" className={etq}>Detalle del motivo</label><textarea id="segCMotivoTexto" rows={2} className={chico}></textarea></div>
          </div>
          <div><label htmlFor="segCNota" className={etq}>Observación</label><textarea id="segCNota" rows={3} className={chico}></textarea></div>
          <p id="segCError" role="alert" className={error}></p>
        </div>
      </Modal>

      <Modal id="segModalFrecuencia" tituloId="segFTitulo" titulo="Cambiar frecuencia" cerrar={<BotonCerrar id="segFCerrarBtn" />}
        pie={<><Cancelar id="segFCancelar" /><Button id="segFGuardar" type="button" variant="primary" className={botonChico}>Guardar</Button></>}>
        <p id="segFSub" className={ayuda}></p>
        <div><label htmlFor="segFNueva" className={etq}>Nueva frecuencia (días)</label><input id="segFNueva" type="number" min="1" max="365" className={cx(chico, 'mono')} /></div>
        <div id="segFRapidas" className="flex flex-wrap gap-1.5" role="group" aria-label="Frecuencias rápidas"></div>
        <div><label htmlFor="segFMotivo" className={etq}>Motivo (obligatorio)</label><select id="segFMotivo" className={selChico}></select></div>
        <div><label htmlFor="segFMotivoTexto" className={etq}>Detalle del motivo</label><textarea id="segFMotivoTexto" rows={2} className={chico}></textarea></div>
        <p id="segFError" role="alert" className={error}></p>
      </Modal>

      <Modal id="segModalCerrar" tituloId="segXTitulo" titulo="Cerrar seguimiento" cerrar={<BotonCerrar id="segXCerrarBtn" />}
        pie={<><Cancelar id="segXCancelar" /><Button id="segXGuardar" type="button" variant="primary" className={botonChico}>Cerrar seguimiento</Button></>}>
        <p id="segXSub" className={ayuda}></p>
        <div><label htmlFor="segXResultado" className={etq}>Resultado (obligatorio)</label><select id="segXResultado" className={selChico}></select></div>
        <div><label htmlFor="segXOm" className={etq}>OM <span className="font-normal">(opcional)</span></label><input id="segXOm" type="text" className={cx(chico, 'mono')} /></div>
        <div><label htmlFor="segXMotivo" className={etq}>Motivo (obligatorio)</label><textarea id="segXMotivo" rows={3} className={chico}></textarea></div>
        <p id="segXError" role="alert" className={error}></p>
      </Modal>

      <Modal id="segModalPuntos" tituloId="segPTitulo" titulo="Cambiar puntos" cerrar={<BotonCerrar id="segPCerrarBtn" />}
        pie={<><Cancelar id="segPCancelar" /><Button id="segPGuardar" type="button" variant="primary" className={botonChico}>Guardar</Button></>}>
        <p id="segPSub" className={ayuda}></p>
        <div id="segPPuntos" className="grid grid-cols-2 gap-1.5"></div>
        <div className="flex gap-2">
          <label htmlFor="segPExtra" className="sr-only">Agregar punto</label>
          <input id="segPExtra" type="text" placeholder="Agregar punto" className={chico} />
          <Button id="segPAgregar" type="button" variant="secondary" className={botonChico}>Agregar</Button>
        </div>
        <div><label htmlFor="segPMotivo" className={etq}>Motivo</label><input id="segPMotivo" type="text" className={chico} /></div>
        <p id="segPError" role="alert" className={error}></p>
      </Modal>

      <Modal id="segModalWa" tituloId="segWaTitulo" titulo={<><i aria-hidden="true" className="fa-brands fa-whatsapp mr-2 text-emerald-700 dark:text-emerald-400" />Reporte WhatsApp de seguimientos</>} ancho="max-w-2xl" cerrar={<BotonCerrar id="segWaCerrarBtn" />}
        pie={<>
          <Button id="segWaCopiar" type="button" variant="secondary" className={botonChico}><Ico n="fa-copy" regular className="mr-2" /><span>Copiar texto</span></Button>
          <Button id="segWaAbrir" type="button" variant="primary" className={botonChico}><i aria-hidden="true" className="fa-brands fa-whatsapp mr-2" /><span>Abrir WhatsApp</span></Button>
        </>}>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="segWaSemana" className="text-xs font-medium text-gray-700 dark:text-gray-300">Semana PMS</label>
          <select id="segWaSemana" className={cx(selChico, 'w-auto')}></select>
          <span id="segWaConteo" className={ayuda}></span>
        </div>
        <textarea id="segWaTexto" aria-label="Texto del reporte de seguimientos" rows={16} className={cx(chico, 'mono leading-relaxed')}></textarea>
      </Modal>

      <Modal id="segModalMigracion" tituloId="segMigTitulo" titulo="Migración de seguimientos existentes" ancho="max-w-2xl" cerrar={<BotonCerrar id="segMigCerrarBtn" />}
        pie={<><Cancelar id="segMigCancelar" /><Button id="segMigAplicar" type="button" variant="primary" className={botonChico} data-roles="administrador" data-write-action="1">Aplicar (solo llaves nuevas)</Button></>}>
        <p className={ayuda}>Revisa lo que se crearía desde hallazgos en seguimiento, intervenciones/emergentes con seguimiento y ciclos acortados a mano. Nada se escribe hasta presionar «Aplicar», que solo agrega llaves nuevas y no cambia el origen.</p>
        <p id="segMigResumen" className="text-xs font-medium text-gray-900 dark:text-gray-50" aria-live="polite"></p>
        <div className="max-h-[50vh] overflow-y-auto"><ul id="segMigLista" className="space-y-1.5 text-xs"></ul></div>
        <p id="segMigError" role="alert" className={error}></p>
      </Modal>
    </>
  );
}

montarPagina(<Seguimientos />);
