// Piezas comunes de las páginas React + Tremor (solo presentación).
import { useEffect, useState, type ReactNode } from 'react';
import { cx } from '../components/tremor/utils/cx';

/** Icono Font Awesome (la suite ya sirve la fuente; no agrega peso). */
export function Ico({ n, className, regular = false }: { n: string; className?: string; regular?: boolean }) {
  return <i aria-hidden="true" className={cx(regular ? 'fa-regular' : 'fa-solid', n, className)} />;
}

/**
 * Cabecera común. js/ui.js inserta su barra (marca, Menú, Solo lectura, tema,
 * Vista Mandante, Salir) como primer hijo del <div> interior: por eso el
 * <header class="glass-header"> y su <div> directo deben existir al montar.
 */
export function Cabecera({ titulo, subtitulo, insignias, acciones, ancho = 'max-w-7xl' }: {
  titulo: ReactNode; subtitulo?: ReactNode; insignias?: ReactNode; acciones?: ReactNode; ancho?: string;
}) {
  return (
    <header className="glass-header tr-cabecera sticky top-0 z-30 py-3">
      <div className={cx(ancho, 'mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 lg:px-8')}>
        <div className="min-w-0 tr-cabecera-titulo">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-50 sm:text-xl">{titulo}</h1>
            {insignias}
          </div>
          {subtitulo ? <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{subtitulo}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">{acciones}<BotonTema /></div>
      </div>
    </header>
  );
}

/** Título de tarjeta al estilo Tremor: texto pequeño semibold + descripción gris. */
export function TituloTarjeta({ icono, titulo, descripcion, derecha, id, nivel = 2 }: {
  icono?: string; titulo: ReactNode; descripcion?: ReactNode; derecha?: ReactNode; id?: string; nivel?: 2 | 3;
}) {
  const H = nivel === 2 ? 'h2' : 'h3';
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <H id={id} className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-50">
          {icono ? <Ico n={icono} className="text-gray-500 dark:text-gray-400" /> : null}
          <span>{titulo}</span>
        </H>
        {descripcion ? <p className="mt-1 text-xs leading-5 text-gray-600 dark:text-gray-400">{descripcion}</p> : null}
      </div>
      {derecha ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [&>*]:min-w-0 [&>*]:max-w-full">{derecha}</div> : null}
    </div>
  );
}

/** «PanchItA» con las letras IA marcadas, igual que en el resto de la suite. */
export function PanchItA() {
  return <>Panch<span className="panchita-ia">I</span>t<span className="panchita-ia">A</span></>;
}

/** Estilo Tremor para controles nativos que los módulos existentes leen y rellenan (select, input, textarea). */
export const campo = cx(
  'block w-full appearance-none rounded-md border px-2.5 py-2 text-sm shadow-xs outline-hidden transition sm:text-sm',
  'border-gray-300 dark:border-gray-800 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50',
  'placeholder-gray-400 dark:placeholder-gray-500',
  'focus:ring-2 focus:ring-blue-200 focus:border-blue-500 dark:focus:ring-blue-700/30 dark:focus:border-blue-700',
  'disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-400 dark:disabled:border-gray-700 dark:disabled:bg-gray-800 dark:disabled:text-gray-500'
);
export const campoSelect = cx(campo, 'tr-select pr-8');
export const etiqueta = 'block text-sm font-medium text-gray-900 dark:text-gray-50';
export const etiquetaChica = 'block text-xs font-medium text-gray-700 dark:text-gray-300';

/** Único selector de apariencia: claro / oscuro (js/tema-tremor.js). Sin skins. */
export function BotonTema() {
  const [tema, setTema] = useState<'light' | 'dark'>(() => window.MonconTemaTremor?.actual() ?? 'light');
  useEffect(() => {
    const alCambiar = (e: Event) => setTema((e as CustomEvent<{ tema: 'light' | 'dark' }>).detail.tema);
    document.addEventListener('moncon-tremor-tema', alCambiar);
    return () => document.removeEventListener('moncon-tremor-tema', alCambiar);
  }, []);
  const oscuro = tema === 'dark';
  const titulo = oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  return (
    <button
      id="tremorTemaToggle"
      type="button"
      aria-pressed={oscuro}
      aria-label={titulo}
      title={titulo}
      onClick={() => window.MonconTemaTremor?.alternar()}
      className={cx(
        'inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium shadow-xs transition',
        'border-gray-300 bg-white text-gray-900 hover:bg-gray-50',
        'dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:hover:bg-gray-900/60',
        'outline-0 outline-offset-2 outline-blue-500 focus-visible:outline-2'
      )}
    >
      <Ico n={oscuro ? 'fa-sun' : 'fa-moon'} />
      <span className="hidden sm:inline">{oscuro ? 'Modo claro' : 'Modo oscuro'}</span>
    </button>
  );
}

/** Fila superior: enlace de vuelta (portal u otra página) y, opcionalmente, algo a la derecha. */
export function Volver({ href = './index.html', texto = 'Volver al portal principal', ancho = 'max-w-7xl', derecha }: {
  href?: string; texto?: string; ancho?: string; derecha?: ReactNode;
}) {
  return (
    <div className={cx(ancho, 'mx-auto flex w-full items-center justify-between gap-3 px-4 pt-3 lg:px-8')}>
      <a href={href} className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 transition hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50">
        <Ico n="fa-arrow-left" /> {texto}
      </a>
      {derecha}
    </div>
  );
}

/** Pie común de las páginas de la suite. */
export function Pie({ ancho = 'max-w-7xl' }: { ancho?: string }) {
  return (
    <footer className={cx(ancho, 'mx-auto w-full px-4 pb-5 lg:px-8')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-4 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
        <span>Equipo de monitoreo de condiciones planta · CPF Ingeniería Ltda</span>
        <span>Desarrollado por <strong className="font-semibold text-gray-700 dark:text-gray-300">Francisco Leiva</strong> · Mina Los Colorados</span>
      </div>
    </footer>
  );
}

/** Insignia gris de la cabecera (planta, «Sin escribir en la base»…), clases del Badge neutral de Tremor. */
export const insigniaNeutra = 'inline-flex items-center gap-x-1 whitespace-nowrap rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-900 ring-1 ring-inset ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-400 dark:ring-gray-400/20';

/** Celda de encabezado compacta para las tablas Tremor cuyo cuerpo escriben los módulos existentes. */
export const thChica = 'px-3 py-2.5 text-xs font-semibold whitespace-nowrap';

/** Botón «×» de un diálogo; el módulo existente le engancha el cierre por id. */
export function BotonCerrar({ id }: { id: string }) {
  return <button id={id} type="button" aria-label="Cerrar" className="rounded-md p-1 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-50"><Ico n="fa-xmark" /></button>;
}

/**
 * Diálogo modal que un módulo existente abre/cierra alternando la clase `hidden`
 * del contenedor (id). Fondo y tarjeta Tremor; el contenido lo pone la página.
 */
export function Modal({ id, tituloId, titulo, cerrar, children, pie, ancho = 'max-w-md' }: {
  id: string; tituloId: string; titulo: ReactNode; cerrar: ReactNode; children: ReactNode; pie?: ReactNode; ancho?: string;
}) {
  return (
    <div id={id} className="fixed inset-0 z-50 flex hidden items-center justify-center bg-gray-950/60 p-4 backdrop-blur-xs">
      <div role="dialog" aria-modal="true" aria-labelledby={tituloId} className={cx('w-full space-y-4 rounded-lg border border-gray-200 bg-white p-5 shadow-lg dark:border-gray-800 dark:bg-gray-950', ancho)}>
        <div className="flex items-center justify-between gap-2">
          <h3 id={tituloId} className="text-sm font-semibold text-gray-900 dark:text-gray-50">{titulo}</h3>
          {cerrar}
        </div>
        {children}
        {pie ? <div className="flex items-center justify-end gap-2 border-t border-gray-200 pt-3 dark:border-gray-800">{pie}</div> : null}
      </div>
    </div>
  );
}

/**
 * Atributos del contenedor con desplazamiento horizontal de una tabla (TableRoot): se puede enfocar
 * con el teclado para desplazarla (axe scrollable-region-focusable) y se anuncia con su nombre.
 */
export const desplazable = (nombre: string) => ({ tabIndex: 0, role: 'region', 'aria-label': nombre, className: 'tr-legado tr-desplazable' });
