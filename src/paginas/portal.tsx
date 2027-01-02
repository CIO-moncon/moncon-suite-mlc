// ============================================================================
// Portal (index.html) — React + Tremor.
// ----------------------------------------------------------------------------
// Solo presentación. Todos los id que usan el script de datos del portal
// (inline en index.html, sin cambios), portal-clima-reloj.js, portal-moncon-pro.js,
// kpi-tendencia-portal.js, portal-heatmap.js y pancha-propuestas.js se conservan.
// Lo único con estado React es «Hallazgos abiertos», que escucha el evento
// moncon-portal-datos que ya publica el portal y usa las funciones de norma de
// js/umbrales-norma.js (las mismas del resto de la suite).
// ============================================================================
import { useEffect, useState, type ReactNode } from 'react';
import { montarPagina } from '../ui/montar';
import { Cabecera, Ico, PanchItA, TituloTarjeta } from '../ui/comunes';
import { Card } from '../components/tremor/Card';
import { Badge } from '../components/tremor/Badge';
import { Button } from '../components/tremor/Button';
import { BarList } from '../components/tremor/BarList';
import { CategoryBar } from '../components/tremor/CategoryBar';
import { cx } from '../components/tremor/utils/cx';
import { esHallazgoAbierto, normalizarSeveridadHallazgo } from '@legado/umbrales-norma.js?v=2026-12-26r31';
import { formatearDelta, resumirAmenazasSemanales, type ResumenAmenazasSemanales } from '@legado/amenazas-semanal-core.js?v=2027-01-01v1';

// ---------------------------------------------------------------- KPI
type Kpi = { id: string; href: string; titulo: string; etiqueta: string; cardId?: string; icono: string };

const KPI_EJECUTIVOS: Kpi[] = [
  { id: 'kpiCriticosActivos', cardId: 'kpiCriticosCard', href: './mapa-planta.html', titulo: 'Abrir Mapa Interactivo Multi-Nivel de Planta', etiqueta: 'Críticos activos', icono: 'fa-triangle-exclamation' },
  { id: 'kpiFueraCiclo', href: './ciclos.html', titulo: 'Abrir Control de Ciclos y Proyección PMS', etiqueta: 'Fuera de ciclo', icono: 'fa-gauge-high' },
  { id: 'kpiSapAdherencia', href: './control-sap.html', titulo: 'Abrir Control Gestión SAP (PMS & KPI)', etiqueta: 'Adherencia PMS', icono: 'fa-bullseye' },
  { id: 'kpiSapAdjuntos', href: './control-sap.html', titulo: 'Abrir Control Gestión SAP (adjuntos técnicos y REPROG)', etiqueta: 'Adjuntos SAP', icono: 'fa-paperclip' }
];

function TarjetaKpi({ k }: { k: Kpi }) {
  return (
    <a
      id={k.cardId}
      href={k.href}
      title={k.titulo}
      className={cx(
        'kpi-exec-card tr-kpi group block min-w-0 rounded-lg border p-3 shadow-xs transition sm:p-4',
        'border-gray-200 bg-white hover:bg-gray-50 dark:border-gray-800 dark:bg-[#090E1A] dark:hover:bg-gray-900/60'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs text-gray-600 dark:text-gray-400 sm:text-sm">{k.etiqueta}</span>
        <Ico n={k.icono} className="text-xs text-gray-400 dark:text-gray-500" />
      </div>
      <div id={k.id} className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-50 mp-tabular" data-skel="valor"></div>
      <div id={`${k.id}Sub`} className="mt-1 truncate text-xs text-gray-600 dark:text-gray-400 tabular-nums" data-skel="linea"></div>
    </a>
  );
}

function GrupoKpi({ titulo, derecha, kpis }: { titulo: string; derecha: ReactNode; kpis: Kpi[] }) {
  return (
    <div className="space-y-2">
      <div className="mp-section-label flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-gray-900 dark:text-gray-50">{titulo}</h3>
        {derecha}
      </div>
      <div className="kpi-grid grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4" aria-busy="true">
        {kpis.map((k) => <TarjetaKpi key={k.id} k={k} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Amenazas y hallazgos (comparativo semanal, React + Tremor)
const SEV_COLOR_BG: Record<string, string> = {
  CRITICO: 'bg-(--isa-critico)',
  ALERTA: 'bg-(--isa-alerta)',
  PRECAUCION: 'bg-(--isa-precaucion)',
  NORMAL: 'bg-(--isa-ok)',
  SIN_DATO: 'bg-(--isa-sin-dato)'
};
const SEV_BORDER_TOP: Record<string, string> = {
  CRITICO: 'border-t-(--isa-critico)',
  ALERTA: 'border-t-(--isa-alerta)',
  PRECAUCION: 'border-t-(--isa-precaucion)',
  NORMAL: 'border-t-(--isa-ok)',
  SIN_DATO: 'border-t-(--isa-sin-dato)'
};

function claseDelta(delta: number) {
  if (delta > 0) return 'bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300';
  if (delta < 0) return 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300';
  return 'text-gray-600 dark:text-gray-400';
}

function resumirHallazgos(d: Window['__monconPortalDatos']): ResumenAmenazasSemanales | null {
  if (!d) return null;
  const r = resumirAmenazasSemanales(d.hallazgos || {}, d.activos || {});
  if (r.totales.hoy === 0 && Object.values(d.hallazgos || {}).some((h) => h && esHallazgoAbierto(h))) {
    void normalizarSeveridadHallazgo(undefined);
  }
  return r;
}

function HallazgosAbiertos() {
  const [r, setR] = useState<ResumenAmenazasSemanales | null>(() => resumirHallazgos(window.__monconPortalDatos));
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    const alLlegar = (e: Event) => setR(resumirHallazgos((e as CustomEvent).detail));
    document.addEventListener('moncon-portal-datos', alLlegar);
    return () => document.removeEventListener('moncon-portal-datos', alLlegar);
  }, []);

  const exportarPptx = async () => {
    if (generando) return;
    setGenerando(true);
    try {
      const d = window.__monconPortalDatos;
      // El generador PPTX (y PptxGenJS) se descarga al pedir la presentación, no al abrir el portal.
      const { descargarPptxAmenazas } = await import('@legado/amenazas-pptx.js?v=2027-01-01v9');
      const { fileName } = await descargarPptxAmenazas({
        hallazgos: d ? d.hallazgos : undefined,
        activos: d ? d.activos : undefined
      });
      const ui = (window as any).MonconUI;
      if (ui && ui.toast) ui.toast(`Presentación generada: ${fileName}`, 'success');
    } catch (err) {
      const ui = (window as any).MonconUI;
      const msg = err instanceof Error ? err.message : String(err);
      if (ui && ui.toast) ui.toast(`No se pudo generar el PowerPoint: ${msg}`, 'error');
    } finally {
      setGenerando(false);
    }
  };

  const sevPrincipales = r ? r.porSeveridad.slice(0, 4) : [];
  const barValues = r ? r.porSeveridad.map((s) => s.hoy) : [];
  const barColors = r
    ? r.porSeveridad.map((s) =>
        s.clave === 'CRITICO' ? 'isaCritico'
          : s.clave === 'ALERTA' ? 'isaAlerta'
            : s.clave === 'PRECAUCION' ? 'isaPrecaucion'
              : s.clave === 'NORMAL' ? 'isaOk' : 'isaSinDato'
      )
    : [];
  const maxBadActor = r && r.porEquipoTodos.length ? r.porEquipoTodos[0].hoy : 0;

  return (
    <Card className="p-5" aria-labelledby="trHallazgosTitulo">
      <TituloTarjeta
        id="trHallazgosTitulo"
        icono="fa-clipboard-check"
        titulo="Amenazas y hallazgos activos · comparativo semanal"
        descripcion={r
          ? `Corte ${r.corteAnteriorCL} → ${r.corteActualCL} · ${r.semanaPms} · severidad normalizada (ISA-101) y área real del equipo.`
          : 'Por severidad normalizada (ISA-101) y por área real del equipo. Se actualiza con los mismos datos del portal.'}
        derecha={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" className="h-7 gap-1.5 px-2.5 py-1 text-xs" onClick={exportarPptx} disabled={generando}>
              <Ico n={generando ? 'fa-circle-notch' : 'fa-file-export'} className={generando ? 'fa-spin text-[11px]' : 'text-[11px] text-rose-700 dark:text-rose-400'} />
              <span>{generando ? 'Generando…' : 'Descargar PPTX'}</span>
            </Button>
            <a href="./hallazgos.html" className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
              Ver hallazgos <Ico n="fa-arrow-right" className="text-[10px]" />
            </a>
          </div>
        }
      />
      {!r ? (
        <div className="mt-4 space-y-2" aria-hidden="true"><div className="mp-skeleton h-3 w-full" /><div className="mp-skeleton h-24 w-full" /></div>
      ) : r.totales.hoy === 0 && r.totales.antes === 0 ? (
        <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">Sin hallazgos abiertos en el período.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {/* Resumen superior + 4 tarjetas de variación por severidad */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <p className="text-3xl font-semibold tabular-nums text-gray-900 dark:text-gray-50">{r.totales.hoy}</p>
                <span className="text-xs text-gray-600 dark:text-gray-400">abiertos hoy</span>
                <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums', claseDelta(r.totales.delta))}>
                  {r.totales.antes} → {r.totales.hoy} ({formatearDelta(r.totales.delta)}{r.totales.deltaPct ? `; ${r.totales.deltaPct}` : ''})
                </span>
              </div>
              <CategoryBar values={barValues} colors={barColors as any} showLabels={false} aria-hidden="true" />
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <strong className="font-semibold text-gray-900 dark:text-gray-100">{r.totales.critAlertaHoy}</strong> crítico/alerta ({String(r.totales.participacionHoy).replace('.', ',')} % del total) · {r.titularSeveridad}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-7">
              {sevPrincipales.map((s) => (
                <div key={s.clave} className={cx('rounded-md border border-gray-200 border-t-4 bg-white p-3 dark:border-gray-800 dark:bg-gray-950/60', SEV_BORDER_TOP[s.clave])}>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
                    <span className={cx('size-2 shrink-0 rounded-xs', SEV_COLOR_BG[s.clave])} aria-hidden="true" />
                    <span className="truncate">{s.etiqueta}</span>
                  </div>
                  <p className="mt-1.5 text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-50">{s.antes} → {s.hoy}</p>
                  <p className={cx('mt-0.5 inline-block rounded-sm px-1.5 py-0.5 text-[11px] font-medium tabular-nums', claseDelta(s.delta))}>
                    {s.delta === 0 ? 'Sin variación' : `${formatearDelta(s.delta)}${s.deltaPct ? ` (${s.deltaPct})` : ''}`}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Comparativo por área + Bad Actors por equipo */}
          <div className="grid grid-cols-1 gap-5 border-t border-gray-200 pt-4 dark:border-gray-800 lg:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Comparativo por área</h3>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">C/A = Crítico + Alerta</span>
              </div>
              <div className="overflow-x-auto rounded-md border border-gray-200 dark:border-gray-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-600 dark:bg-gray-900/70 dark:text-gray-400">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Área</th>
                      <th className="px-2 py-2 text-center font-semibold">Ant.</th>
                      <th className="px-2 py-2 text-center font-semibold">Hoy</th>
                      <th className="px-2 py-2 text-center font-semibold">Δ</th>
                      <th className="px-2 py-2 text-center font-semibold">C/A</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                    {r.porArea.slice(0, 7).map((a) => (
                      <tr key={a.area} className={a.delta > 0 ? 'bg-rose-50/40 dark:bg-rose-500/5' : a.delta < 0 ? 'bg-emerald-50/40 dark:bg-emerald-500/5' : ''}>
                        <td className="px-2.5 py-1.5 font-medium text-gray-900 dark:text-gray-100">{a.area}</td>
                        <td className="px-2 py-1.5 text-center tabular-nums text-gray-600 dark:text-gray-400">{a.antes}</td>
                        <td className="px-2 py-1.5 text-center font-semibold tabular-nums text-gray-900 dark:text-gray-50">{a.hoy}</td>
                        <td className="px-2 py-1.5 text-center">
                          <span className={cx('inline-block rounded-sm px-1.5 py-0.5 text-[11px] font-semibold tabular-nums', claseDelta(a.delta))}>{formatearDelta(a.delta)}</span>
                        </td>
                        <td className="px-2 py-1.5 text-center tabular-nums text-gray-700 dark:text-gray-300">{a.critHoy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {r.titularesArea.length > 0 && (
                <p className="mt-2 text-[11px] text-gray-600 dark:text-gray-400">{r.titularesArea.join(' ')}</p>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Top equipos (Bad Actors)</h3>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">{r.totales.equiposConHallazgos} equipo(s)</span>
              </div>
              <div className="overflow-x-auto rounded-md border border-gray-200 dark:border-gray-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-600 dark:bg-gray-900/70 dark:text-gray-400">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Equipo</th>
                      <th className="px-2 py-2 font-semibold">Área</th>
                      <th className="px-2 py-2 text-center font-semibold">Ant.</th>
                      <th className="px-2 py-2 text-center font-semibold">Hoy</th>
                      <th className="px-2 py-2 text-center font-semibold">Δ</th>
                      <th className="px-2 py-2 text-center font-semibold">C/A</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                    {r.porEquipoTodos.slice(0, 7).map((e) => (
                      <tr key={e.mh} className={e.delta > 0 ? 'bg-rose-50/40 dark:bg-rose-500/5' : e.delta < 0 ? 'bg-emerald-50/40 dark:bg-emerald-500/5' : ''}>
                        <td className="px-2.5 py-1.5 font-semibold text-blue-700 dark:text-blue-400">
                          <a href={`./centro-operaciones.html?mh=${encodeURIComponent(e.mh)}`} className="hover:underline">{e.mh}</a>
                        </td>
                        <td className="max-w-[140px] truncate px-2 py-1.5 text-gray-600 dark:text-gray-400" title={e.area}>{e.area}</td>
                        <td className="px-2 py-1.5 text-center tabular-nums text-gray-600 dark:text-gray-400">{e.antes}</td>
                        <td className="px-2 py-1.5 text-center font-semibold tabular-nums text-gray-900 dark:text-gray-50">{e.hoy}</td>
                        <td className="px-2 py-1.5 text-center">
                          <span className={cx('inline-block rounded-sm px-1.5 py-0.5 text-[11px] font-semibold tabular-nums', claseDelta(e.delta))}>{formatearDelta(e.delta)}</span>
                        </td>
                        <td className="px-2 py-1.5 text-center font-medium tabular-nums text-gray-700 dark:text-gray-300">{e.critico + e.alerta}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {r.titularBadActors && maxBadActor > 0 && (
                <p className="mt-2 text-[11px] text-gray-600 dark:text-gray-400">{r.titularBadActors}</p>
              )}
              {r.porArea.length === 0 && <BarList data={[]} />}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- Módulos
type Modulo = { href: string; icono: string; titulo: string; desc: string; tags: [ReactNode, ReactNode]; roles?: string };
const MODULOS: Modulo[] = [
  { href: './ciclos.html', icono: 'fa-gauge-high', titulo: 'Control de Ciclos', desc: 'Consolidado SAP, avance por área real, proyección PMS y vencimientos por equipo.', tags: ['30D estándar', 'PMS proyectado'] },
  { href: './hallazgos.html', icono: 'fa-clipboard-check', titulo: 'Hallazgos y Terreno', desc: 'Registro, evidencia fotográfica, memoria de seguimiento y cierre auditado.', tags: ['Terreno', 'Seguimiento'] },
  { href: './centro-operaciones.html#coRulSection', icono: 'fa-satellite-dish', titulo: 'Centro 360° & RUF / RUL', desc: 'Cruce integral, severidad ISO 20816-3, tendencia de aceite y proyección RUL en un solo lugar.', tags: ['ISO 20816-3', '360° + RUL'] },
  { href: './sensores-dynamox.html', icono: 'fa-tower-broadcast', titulo: 'Sensores Dynamox', desc: 'Telemetría DynaLogger, estado de Gateways, alertas de batería y rutas de descarga.', tags: ['Gateway / App', 'Ruta PDF'] },
  { href: './control-sap.html', icono: 'fa-clipboard-list', titulo: 'Control Gestión SAP', desc: 'Adherencia PMS semanal, control de adjuntos KPI, cierres CTEC, emergentes y REPROG.', tags: ['IW38 / IW39', 'Adherencia KPI'] },
  { href: './informes-om.html', icono: 'fa-file-shield', titulo: 'Informes técnicos OM', desc: 'Emisión de respaldos PDF por equipo MH, línea base de componentes y enlace automático SAP.', tags: ['Respaldo OM', 'PDF Oficial'] },
  { href: './espectros-ia.html', icono: 'fa-brain', titulo: 'Diagnóstico Espectral IA', desc: 'Análisis FFT y formas de onda (Dynamox, SKF, Fluke) con un modelo de visión abierto bajo norma ISO 20816.', tags: ['Ctrl + V FFT', 'Gemma 4 · abierto'] },
  { href: './mapa-planta.html', icono: 'fa-map-location-dot', titulo: 'Mapa Multi-Nivel', desc: 'Vista satelital y esquemática por niveles (-2 a +3) con concentración de criticidad por área.', tags: ['6 Niveles', 'Geolocalizado'] },
  { href: './seguimientos.html', icono: 'fa-list-check', titulo: 'Seguimientos de condición', desc: 'Un registro por seguimiento: puntos, frecuencia, controles y cada cambio con su motivo; cruce con la semana PMS y las OM.', tags: ['Historial', 'PMS + OM'] },
  { href: './paradas.html', icono: 'fa-calendar-check', titulo: 'Paradas de Planta', desc: 'Lista maestra de alcance P1/P2/P3 y certificación post-partida (As-Found → As-Left ISO 20816).', tags: ['Shut-Down', 'Post-Partida'] },
  { href: './confiabilidad.html', icono: 'fa-ranking-star', titulo: 'Confiabilidad y ROI', desc: 'Pareto de Bad Actors, modos de falla ISO 14224, MTBF, fallas evitadas (USD) y salud tribológica.', tags: ['ISO 14224', 'Valor USD'] },
  {
    href: './usuarios.html', icono: 'fa-users-gear', titulo: 'Usuarios y Roles', desc: 'Perfiles de administrador, analista y usuario; áreas, estado y accesos.', roles: 'administrador',
    tags: ['3 perfiles', <><span id="statUsuariosTotal" className="mono tabular-nums">—</span> <span id="statUsuariosLabel">registrados</span></>]
  }
];

function TarjetaModulo({ m }: { m: Modulo }) {
  return (
    <a
      href={m.href}
      data-roles={m.roles}
      className={cx(
        'tr-modulo group flex flex-col justify-between rounded-lg border p-5 shadow-xs transition',
        'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50',
        'dark:border-gray-800 dark:bg-[#090E1A] dark:hover:border-gray-700 dark:hover:bg-gray-900/60'
      )}
    >
      <div>
        <div className="flex items-center justify-between">
          <span className="flex size-10 items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
            <Ico n={m.icono} />
          </span>
          <span className="flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
            Abrir <Ico n="fa-arrow-right" className="text-[10px] transition group-hover:translate-x-0.5" />
          </span>
        </div>
        <h3 className="mt-4 text-sm font-semibold text-gray-900 dark:text-gray-50">{m.titulo}</h3>
        <p className="mt-1 text-xs leading-5 text-gray-600 dark:text-gray-400">{m.desc}</p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-200 pt-3 dark:border-gray-800">
        <Badge variant="neutral">{m.tags[0]}</Badge>
        <Badge variant="neutral">{m.tags[1]}</Badge>
      </div>
    </a>
  );
}

// ---------------------------------------------------------------- Página
const chip = 'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-700 ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-300 dark:ring-gray-400/20';

function Portal() {
  return (
    <>
      <a href="#mainContent" className="mp-skip-link">Saltar al contenido principal</a>
      <div id="authAccessSlot" className="flex items-center gap-2"></div>

      <Cabecera
        titulo={<>MONCON<span className="hdr-titulo-largo text-gray-500 dark:text-gray-400 font-normal"> · Centro de operaciones</span></>}
        subtitulo="CPF Ingeniería Ltda · Monitoreo de condiciones y confiabilidad de activos"
        insignias={<>
          <Badge variant="neutral">Mina Los Colorados</Badge>
          <Badge variant="neutral">CMP</Badge>
          <div id="syncBadge" role="status" className={cx(chip, 'cursor-help')} title="Conectando a Firebase…" aria-label="Conectando a Firebase…">
            <i id="syncDot" className="fa-solid fa-circle-notch fa-spin text-[10px]" aria-hidden="true"></i>
            <span id="syncText">Conectando…</span>
          </div>
        </>}
      />

      <main id="mainContent" className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 lg:px-8">
        {/* Bienvenida + resumen operativo */}
        <Card className="mp-hero tr-hero space-y-5 p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-gray-200 pb-5 dark:border-gray-800 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Panel de control ejecutivo</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 sm:text-3xl">
                <span id="welcomeGreeting">Bienvenido</span> <span id="welcomeName" className="text-blue-600 dark:text-blue-400"></span>
              </h2>
              <p id="welcomeSummaryHallazgos" className="hidden"></p>
            </div>
            <div className="portal-chips flex shrink-0 flex-wrap items-center gap-2">
              <span id="welcomeRole" className={chip}><Ico n="fa-user-shield" className="text-[10px]" /> Rol</span>
              <span id="welcomeWeekBadge" className={cx(chip, 'mono tabular-nums')}><Ico n="fa-calendar-week" className="text-[10px]" /> <span data-skel="chip" aria-hidden="true"></span></span>
              <span id="welcomeDate" className={cx(chip, 'mono tabular-nums')}><Ico n="fa-calendar" regular className="text-[10px]" /> <span data-skel="chip" aria-hidden="true"></span></span>
              <span id="welcomeTime" className={cx(chip, 'mono tabular-nums')} title="Hora local"><Ico n="fa-clock" regular className="text-[10px]" /> <span data-skel="chip" aria-hidden="true"></span></span>
              <div className="group relative inline-block">
                <span id="welcomeWeather" className={cx(chip, 'mono tabular-nums cursor-pointer')} title="Clima Mina Los Colorados (pasa el puntero para ver 5 días)">
                  <Ico n="fa-sun" className="text-[10px]" /> <span data-skel="chip" aria-hidden="true"></span>
                </span>
                <div id="welcomeWeatherPopup" className="absolute right-0 top-full z-50 mt-2 hidden w-64 rounded-lg border border-gray-200 bg-white p-3 text-left text-xs text-gray-700 shadow-lg group-hover:block dark:border-gray-800 dark:bg-gray-950 dark:text-gray-300">
                  <div className="mb-2 flex items-center justify-between border-b border-gray-200 pb-2 dark:border-gray-800">
                    <span className="font-semibold text-gray-900 dark:text-gray-50"><Ico n="fa-cloud-sun" className="mr-1.5" />Mina Los Colorados</span>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400">5 días</span>
                  </div>
                  <div id="welcomeWeatherDays" className="tr-clima space-y-1.5 text-[11px]">Cargando pronóstico...</div>
                </div>
              </div>
              <Button id="portalActualizarAhora" type="button" variant="secondary" className="h-7 px-2 py-1 text-xs" title="Los datos de Ciclos, SAP e informes se guardan 10 min en este equipo. Pulsa para pedirlos frescos a Firebase.">
                <Ico n="fa-rotate-right" className="mr-1.5 text-[10px]" /> Actualizar
              </Button>
            </div>
          </div>

          <div>
            <p id="portalKpiEstado" className="sr-only" role="status" aria-live="polite">Cargando indicadores…</p>
            <GrupoKpi
              titulo="Resumen ejecutivo"
              derecha={<span id="sapKpiPeriodLabel" className="text-xs tabular-nums text-gray-500 dark:text-gray-400">Semana SAP activa</span>}
              kpis={KPI_EJECUTIVOS}
            />
          </div>
        </Card>

        <div id="trHallazgosRaiz"><HallazgosAbiertos /></div>

        {/* Buscador 360° (lo inserta js/portal-moncon-pro.js) */}
        <div id="portalSearchSlot"></div>

        {/* Módulos */}
        <section className="space-y-3" aria-labelledby="trModulosTitulo">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="trModulosTitulo" className="text-base font-semibold text-gray-900 dark:text-gray-50">Módulos de trabajo</h2>
              <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Suite integral para el ciclo operativo de monitoreo de condición, telemetría y respaldos SAP.</p>
            </div>
            <Badge variant="neutral"><Ico n="fa-layer-group" className="mr-0.5" /><span id="moduleCountBadge">11 módulos</span></Badge>
          </div>
          <div className="mp-grid grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {MODULOS.map((m) => <TarjetaModulo key={m.href} m={m} />)}
          </div>
          <a
            href="./biblioteca.html"
            className="group mt-4 flex flex-col justify-between gap-5 rounded-lg border border-gray-200 bg-white p-5 shadow-xs transition hover:bg-gray-50 dark:border-gray-800 dark:bg-[#090E1A] dark:hover:bg-gray-900/60 lg:flex-row lg:items-center"
          >
            <div className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300"><Ico n="fa-book-open-reader" /></span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-50">Biblioteca técnica y simulador</h3>
                  <Badge>Conocimiento</Badge>
                </div>
                <p className="mt-1 max-w-3xl text-xs leading-5 text-gray-600 dark:text-gray-400">
                  Biblioteca de apoyo con conceptos por nivel, glosario, guía por tipo de máquina y buscador de fallas; además, simulación de espectros y catálogo de fallas típicas y atípicas.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {['Conceptos', 'Glosario', 'Máquinas', 'Buscador de fallas', 'Órbitas'].map((t) => <Badge key={t} variant="neutral">{t}</Badge>)}
                </div>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white transition group-hover:bg-blue-700">
              Abrir biblioteca <Ico n="fa-arrow-right" className="text-[10px]" />
            </span>
          </a>
        </section>

        {/* Monitor operativo (ISA-101 nivel 1, bajo demanda): js/portal-heatmap.js + js/pancha-propuestas.js */}
        <section id="portalIsa101Section">
          <details id="portalDetalleOperativo" className="mp-card mp-ops-details tr-detalles">
            <summary className="mp-ops-details__summary">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <Ico n="fa-table-cells" className="text-gray-500 dark:text-gray-400" />
                <span>Monitor operativo · Mapa de calor, alarmas ISA-18.2 y propuestas de <PanchItA /></span>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <span id="panchaPropuestasCount" className="mp-chip mp-chip--neutral">0 pendientes</span>
                <span id="portalAlarmsBadge" className="mp-chip mp-chip--neutral" data-skel="chip"></span>
                <span className="hidden text-xs font-normal text-gray-500 dark:text-gray-400 sm:inline">Despliega para cargar el detalle en vivo</span>
                <Ico n="fa-chevron-down" className="mp-ops-details__chev text-xs text-gray-500 dark:text-gray-400" />
              </div>
            </summary>
            <div className="mp-ops-details__body space-y-4">
              <div className="space-y-3">
                <TituloTarjeta
                  icono="fa-table-cells"
                  titulo="Mapa de calor · área × últimas 8 semanas PMS"
                  descripcion="Celdas normales en tono neutro para que las anomalías salten a la vista (ANSI/ISA-101.01). Pasa el cursor para ver el peor equipo y su norma ISO."
                  derecha={
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtro por técnica">
                      <button type="button" data-hm-tech="TODAS" className="mp-btn mp-btn--primary px-2.5 py-1.5 text-xs">Todas</button>
                      <button type="button" data-hm-tech="VIBRACION" className="mp-btn px-2.5 py-1.5 text-xs">Vibración</button>
                      <button type="button" data-hm-tech="ACEITE" className="mp-btn px-2.5 py-1.5 text-xs">Aceite</button>
                      <button type="button" data-hm-tech="TERMOGRAFIA" className="mp-btn px-2.5 py-1.5 text-xs">Termografía</button>
                    </div>
                  }
                />
                <div id="portalHeatmapContainer" className="min-h-[160px]"><div className="mp-skeleton h-36 w-full"></div></div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-2 text-[11px] text-gray-600 dark:border-gray-800 dark:text-gray-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mp-chip mp-chip--ok" data-severity="normal">Normal (zona A)</span>
                    <span className="mp-chip mp-chip--caution" data-severity="precaucion">Precaución (zona B / MEDIA)</span>
                    <span className="mp-chip mp-chip--warn" data-severity="alerta">Alerta (zona C / ALTA)</span>
                    <span className="mp-chip mp-chip--crit" data-severity="critico">Crítico (zona D / A2)</span>
                    <span className="mp-chip mp-chip--nodata" data-severity="sin-dato">Sin dato / detenido</span>
                  </div>
                  <span className="text-[10px]">ISO 20816-3/9 · ISO 4406 / ASTM D7720 · ISO 18434-1 / NETA ΔT</span>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 border-t border-gray-200 pt-3 dark:border-gray-800 lg:grid-cols-3">
                <div className="space-y-3 lg:col-span-2">
                  <TituloTarjeta nivel={3} titulo="Alarmas activas por prioridad (ISA-18.2)" descripcion="Agrupadas por equipo MH (anti-avalancha). Solo las críticas sin reconocer parpadean." />
                  <div id="portalAlarmsContainer" className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                    <div className="mp-skeleton h-14 w-full"></div>
                    <div className="mp-skeleton h-14 w-full"></div>
                  </div>
                </div>
                <div className="space-y-3">
                  <TituloTarjeta nivel={3} icono="fa-robot" titulo={<>Propuestas de <PanchItA /></>} />
                  <div id="portalPanchaPropuestas" className="space-y-2 text-xs text-gray-600 dark:text-gray-400">
                    <p>Las propuestas preparadas por los agentes de Pancha aparecerán aquí para tu aprobación con un clic (Nivel 2–3, trazabilidad completa).</p>
                  </div>
                </div>
              </div>
            </div>
          </details>
        </section>

        {/* Estado del sistema + informe mensual */}
        <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Estado del sistema</span>
              <span id="systemStatus" className="tr-estado inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                <span className="size-1.5 rounded-full bg-amber-500"></span> Validando
              </span>
            </div>
            <div className="text-gray-600 dark:text-gray-400">Rol: <strong id="systemRole" className="text-gray-900 dark:text-gray-50">—</strong></div>
            <div className="text-gray-600 dark:text-gray-400">Última lectura: <strong id="systemUpdated" className="mono text-gray-900 dark:text-gray-50">—</strong></div>
          </div>
          <Button id="btnInformeMensual" type="button" variant="primary">
            <Ico n="fa-file-pdf" className="mr-2" /> <span>Informe mensual ejecutivo</span>
          </Button>
        </Card>
      </main>

      <footer className="mx-auto w-full max-w-7xl px-4 pb-5 lg:px-8">
        <div className="portal-footer flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-4 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
          <span>Equipo de monitoreo de condiciones planta · CPF Ingeniería Ltda</span>
          <span>Desarrollado por <strong className="font-semibold text-gray-700 dark:text-gray-300">Francisco Leiva</strong> · Mina Los Colorados · Suite predictiva CMP</span>
        </div>
      </footer>
    </>
  );
}

montarPagina(<Portal />);
