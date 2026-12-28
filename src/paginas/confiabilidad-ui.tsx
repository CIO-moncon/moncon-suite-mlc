// ============================================================================
// Confiabilidad, Bad Actors y ROI (confiabilidad.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación: js/confiabilidad.js (sin cambios) calcula Bad Actors, MTBF
// por familia, fallas evitadas y salud tribológica; escribe los KPI y las tablas
// en los mismos id, dibuja los dos gráficos de Chart.js en sus <canvas>, alterna
// las pestañas (data-conf-tab + mp-btn--primary) y abre el modal de tarifas.
// ============================================================================
import type { ReactNode } from 'react';
import { montarPagina } from '../ui/montar';
import { BotonCerrar, Cabecera, campo, campoSelect, desplazable, Ico, insigniaNeutra, Modal, Pie, thChica, TituloTarjeta, Volver } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Button } from '../components/tremor/Button';
import { Table, TableHeaderCell, TableRoot, TableRow } from '../components/tremor/Table';
import { cx } from '../components/tremor/utils/cx';

const ANCHO = 'max-w-7xl';
const selectCabecera = cx(campoSelect, 'w-auto');
const etqModal = 'mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300';
const campoModal = cx(campo, 'mono py-1.5 text-xs sm:text-xs');

function Kpi({ titulo, id, nota, valorClase, acento }: { titulo: string; id: string; nota: string; valorClase?: string; acento?: boolean }) {
  return (
    <Card className={cx('p-4', acento && 'tr-kpi-acento')}>
      <div className={cx('text-xs font-medium', acento ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-600 dark:text-gray-400')}>{titulo}</div>
      <div id={id} className={cx('mono mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50', valorClase)}>—</div>
      <div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{nota}</div>
    </Card>
  );
}

function TablaTarjeta({ titulo, cabeza, cuerpo, pie }: { titulo: string; cabeza: ReactNode; cuerpo: ReactNode; pie?: ReactNode }) {
  return (
    <Card className="overflow-hidden p-0">
      <h3 className="border-b border-gray-200 px-5 py-3.5 text-sm font-semibold text-gray-900 dark:border-gray-800 dark:text-gray-50">{titulo}</h3>
      <TableRoot {...desplazable(titulo)}>
        <Table className="tr-tabla border-b-0 text-left text-xs">
          {cabeza}
          {cuerpo}
        </Table>
      </TableRoot>
      {pie}
    </Card>
  );
}

const th = (texto: ReactNode, extra?: { title?: string; className?: string }) => <TableHeaderCell className={cx(thChica, extra?.className)} title={extra?.title}>{texto}</TableHeaderCell>;

function Confiabilidad() {
  return (
    <>
      <a href="#trMain" className="mp-skip-link">Saltar al contenido principal</a>
      <Volver ancho={ANCHO} />
      <Cabecera
        ancho={ANCHO}
        titulo="Confiabilidad, Bad Actors y ROI"
        subtitulo="Pareto ISO 14224 · MTBF por familia · Fallas evitadas (Valor MONCON) · Salud tribológica"
        insignias={<span className={insigniaNeutra}>Mina Los Colorados</span>}
        acciones={<>
          <select id="confPeriodoSelect" aria-label="Período de análisis" className={selectCabecera} defaultValue="365">
            <option value="90">Últimos 90 días</option>
            <option value="365">Últimos 365 días</option>
            <option value="all">Todo el histórico</option>
          </select>
          <select id="confAreaSelect" aria-label="Filtrar por área" className={selectCabecera} defaultValue="TODAS">
            <option value="TODAS">Todas las áreas</option>
          </select>
          <Button id="btnRoiTarifas" type="button" variant="secondary" data-roles="administrador,analista" data-write-action="1" data-mandante-hide="1"><Ico n="fa-wrench" className="mr-2" /><span>Tarifas USD/h</span></Button>
          <Button id="btnConfPdf" type="button" variant="primary"><Ico n="fa-file-pdf" className="mr-2" /><span>Informe ROI PDF</span></Button>
        </>}
      />

      <main id="trMain" data-zona-datos="neutra" className={cx(ANCHO, 'mx-auto w-full flex-1 space-y-5 px-4 py-6 lg:px-8')}>
        {/* KPIs SMRP / ROI */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5" aria-label="Indicadores de confiabilidad">
          <Kpi titulo="Fallas evitadas" id="kpiRoiCasos" nota="Intervenciones planificadas" />
          <Kpi titulo="Horas evitadas" id="kpiRoiHoras" nota="Detención no programada" valorClase="text-blue-700 dark:text-blue-400" />
          <Kpi titulo="Valor estimado (USD)" id="kpiRoiUsd" nota="Horas × tarifa área" valorClase="text-emerald-700 dark:text-emerald-400" acento />
          <Kpi titulo="Anticipación P–F" id="kpiLeadTime" nota="Promedio detección → cierre" />
          <Kpi titulo="Tasa de cierre" id="kpiTasaCierre" nota="Hallazgos resueltos" />
        </section>

        {/* Gráficos Pareto y modos de falla: Chart.js (js/confiabilidad.js) */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Gráficos de confiabilidad">
          <Card className="space-y-3 p-5">
            <TituloTarjeta icono="fa-chart-column" titulo="Top 10 Bad Actors (Reincidencia por equipo)" />
            <div className="relative h-64"><canvas id="chartBadActors"></canvas></div>
          </Card>
          <Card className="space-y-3 p-5">
            <TituloTarjeta icono="fa-chart-line" titulo="Pareto de Modos de Falla (ISO 14224)" />
            <div className="relative h-64"><canvas id="chartModosFalla"></canvas></div>
          </Card>
        </section>

        {/* Pestañas: js/confiabilidad.js alterna mp-btn--primary y la clase hidden de cada panel */}
        <section className="space-y-3" aria-label="Detalle de confiabilidad">
          <div className="tr-pestanas flex flex-wrap gap-2" role="group" aria-label="Secciones de confiabilidad">
            <button type="button" data-conf-tab="tabBadActors" className="mp-btn mp-btn--primary px-3 py-2 text-xs">Bad Actors &amp; MTBF</button>
            <button type="button" data-conf-tab="tabRoi" className="mp-btn px-3 py-2 text-xs">Fallas Evitadas (ROI)</button>
            <button type="button" data-conf-tab="tabTribologia" className="mp-btn px-3 py-2 text-xs">Salud Tribológica</button>
          </div>

          <div id="tabBadActors" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TablaTarjeta
              titulo="Top 10 Equipos Reincidentes"
              cuerpo={<tbody id="badActorsBody"></tbody>}
              cabeza={<thead><TableRow>{th('Equipo')}{th('Área')}{th('Total')}{th('Críticos')}{th('Det. imprev.', { title: 'Detenciones imprevistas registradas en Paradas en el período' })}{th('Modo principal')}</TableRow></thead>}
            />
            <TablaTarjeta
              titulo="Intervalo medio entre fallas por familia"
              cuerpo={<tbody id="mtbfBody"></tbody>}
              cabeza={<thead id="mtbfHead"><TableRow>{th('Familia')}{th('Equipos')}{th('Fallas', { title: 'Hallazgos críticos o altos confirmados y detenciones imprevistas, uno por equipo y día' })}{th('Intervalo (días)', { title: 'Tiempo calendario (equipos × días de la ventana) / fallas; no es tiempo de operación' })}</TableRow></thead>}
              pie={<p id="confDetPlanta" className="border-t border-gray-200 px-5 py-3 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-400" aria-live="polite">Sin detenciones imprevistas registradas en Paradas para el período.</p>}
            />
          </div>

          <div id="tabRoi" className="hidden">
            <TablaTarjeta
              titulo="Registro auditable de Fallas Evitadas"
              cuerpo={<tbody id="roiBody"></tbody>}
              cabeza={<thead><TableRow>{th('Equipo')}{th('Área')}{th('Modo de falla')}{th('Aviso SAP')}{th('P–F (días)')}{th('As-Found → As-Left')}{th('Horas', { className: 'text-right' })}{th('Ahorro USD', { className: 'text-right' })}</TableRow></thead>}
            />
          </div>

          <div id="tabTribologia" className="hidden">
            <TablaTarjeta
              titulo="Salud Tribológica y Contaminación por Área (ISO 4406 / ASTM D7720)"
              cuerpo={<tbody id="tribologiaBody"></tbody>}
              cabeza={<thead><TableRow>{th('Área')}{th('Muestras')}{th('Críticos')}{th('Alertas')}{th('Normales')}{th('Alertas principales')}</TableRow></thead>}
            />
          </div>
        </section>
      </main>

      <Pie ancho={ANCHO} />

      {/* Tarifas USD/h: js/confiabilidad.js alterna la clase hidden */}
      <Modal
        id="tarifasModal"
        tituloId="tarifasTitulo"
        titulo="Configurar tarifas de detención (USD/h)"
        cerrar={<BotonCerrar id="tarifasCerrarBtn" />}
        pie={<>
          <Button id="tarifasCancelarBtn" type="button" variant="secondary" className="py-1.5 text-xs">Cancelar</Button>
          <Button id="tarifasGuardarBtn" type="button" variant="primary" className="py-1.5 text-xs">Guardar tarifas</Button>
        </>}
      >
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><label htmlFor="tarifaDefault" className={etqModal}>Tarifa por defecto (USD/h)</label><input id="tarifaDefault" type="number" min="0" step="100" className={campoModal} /></div>
          <div><label htmlFor="tarifaA51" className={etqModal}>AREA 51</label><input id="tarifaA51" type="number" min="0" step="100" className={campoModal} /></div>
          <div><label htmlFor="tarifaA52" className={etqModal}>AREA 52</label><input id="tarifaA52" type="number" min="0" step="100" className={campoModal} /></div>
          <div><label htmlFor="tarifaA53" className={etqModal}>AREA 53</label><input id="tarifaA53" type="number" min="0" step="100" className={campoModal} /></div>
          <div><label htmlFor="tarifaA61" className={etqModal}>AREA 61</label><input id="tarifaA61" type="number" min="0" step="100" className={campoModal} /></div>
        </div>
      </Modal>
    </>
  );
}

montarPagina(<Confiabilidad />);
