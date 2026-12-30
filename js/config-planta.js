// ============================================================================
// CONFIGURACIÓN CENTRALIZADA DE LA PLANTA
// ----------------------------------------------------------------------------
// Única fuente de verdad para identidad, áreas, técnicas, criticidad y rutas
// de Firebase. Para llevar la suite a otra planta, se edita SOLO este archivo.
//
// Uso (módulo ES):
//   import { CONFIG_PLANTA } from './js/config-planta.js';
//
// También queda expuesto como window.CONFIG_PLANTA para scripts inline que
// aún no pueden usar imports. Este módulo NO inicializa Firebase ni toca el DOM.
//
// Nota: las áreas y técnicas se derivan de los datos existentes en el sistema;
// las subáreas no están modeladas hoy y se dejan como arreglos vacíos listos
// para completar por planta. No se duplican aquí los catálogos que ya viven en
// js/biblioteca-contenido.js (MACHINES, KNOWLEDGE, ARTICLES, GLOSSARY).
// ============================================================================

import {
  FAENA_ACTIVA,
  esCodigoEquipoValido,
  normalizarCodigoEquipoFaena,
  tenantPath,
  tenantCacheKey,
  esModuloActivo,
  obtenerUbicacionFaena,
  obtenerCatalogoProblemas
} from './faena-context.js?v=2026-12-22g';

export {
  FAENA_ACTIVA,
  esCodigoEquipoValido,
  normalizarCodigoEquipoFaena,
  tenantPath,
  tenantCacheKey,
  esModuloActivo,
  obtenerUbicacionFaena,
  obtenerCatalogoProblemas
};

const _FAENA_UBI = obtenerUbicacionFaena(FAENA_ACTIVA);
const _FAENA_COD = FAENA_ACTIVA.codigoEquipo || {};

export const CONFIG_PLANTA = {
  version: '2026-12-22g',
  faenaId: FAENA_ACTIVA.id || 'mlc',
  firebaseNamespace: FAENA_ACTIVA.firebaseNamespace || '',
  ubicacion: _FAENA_UBI,
  modulosActivos: FAENA_ACTIVA.modulosActivos ?? '*',
  catalogoProblemas: obtenerCatalogoProblemas(FAENA_ACTIVA),

  // ---------------------------------------------------------------------------
  // Identidad del sitio (leída desde el perfil de la faena activa)
  // ---------------------------------------------------------------------------
  identidad: {
    planta: 'Mina Los Colorados',
    faena: 'Mina Los Colorados',
    organizacion: 'CPF Ingeniería Ltda',
    unidad: 'CMP',
    logo: './assets/logo-cpf.png',
    subtitulo: 'Monitoreo de condiciones y confiabilidad de activos',
    lema: 'Suite predictiva CMP',
    equipo: 'Equipo de Monitoreo de Condiciones Planta',
    desarrollador: 'Francisco Leiva',
    dominioCorreo: '@ndtcpf.cl',
    ...FAENA_ACTIVA.identidad
  },

  // ---------------------------------------------------------------------------
  // Navegación común (una sola barra para las 6 vistas)
  // "roles" vacío = visible para todos; js/ui.js conserva data-roles para que
  // auth.js aplique los permisos reales. No crear menús en los HTML.
  // ---------------------------------------------------------------------------
  navegacion: [
    { id: 'portal', href: './index.html', etiqueta: 'Portal', icono: 'fa-gauge-high', roles: [] },
    { id: 'ciclos', href: './ciclos.html', etiqueta: 'Ciclos', icono: 'fa-rotate', roles: [] },
    { id: 'hallazgos', href: './hallazgos.html', etiqueta: 'Hallazgos', icono: 'fa-clipboard-check', roles: [] },
    { id: 'terreno', href: './terreno.html', etiqueta: 'Terreno PWA', icono: 'fa-mobile-screen-button', roles: [] },
    { id: 'dynamox', href: './sensores-dynamox.html', etiqueta: 'Sensores Dynamox', icono: 'fa-tower-broadcast', roles: [] },
    { id: 'control-sap', href: './control-sap.html', etiqueta: 'Control SAP', icono: 'fa-clipboard-list', roles: [] },
    { id: 'informes-om', href: './informes-om.html', etiqueta: 'Informes OM', icono: 'fa-file-shield', roles: [] },
    { id: 'mediciones-tag', href: './mediciones-tag.html', etiqueta: 'Mediciones TAG', icono: 'fa-wave-square', roles: [] },
    { id: 'analisis-aceite', href: './analisis-aceite.html', etiqueta: 'Análisis Aceite', icono: 'fa-oil-can', roles: [] },
    { id: 'centro-operaciones', href: './centro-operaciones.html', etiqueta: 'Centro 360° MH', icono: 'fa-satellite-dish', roles: [] },
    { id: 'espectros-ia', href: './espectros-ia.html', etiqueta: 'Espectros IA', icono: 'fa-brain', roles: [] },
    { id: 'mapa-planta', href: './mapa-planta.html', etiqueta: 'Mapa de Planta', icono: 'fa-map-location-dot', roles: [] },
    { id: 'activos', href: './activos.html', etiqueta: 'Árbol de activos', icono: 'fa-sitemap', roles: [] },
    { id: 'orbitas', href: './orbitas.html', etiqueta: 'Órbitas de harneros', icono: 'fa-circle-nodes', roles: [] },
    { id: 'paradas', href: './paradas.html', etiqueta: 'Paradas de Planta', icono: 'fa-calendar-check', roles: [] },
    { id: 'confiabilidad', href: './confiabilidad.html', etiqueta: 'Confiabilidad y ROI', icono: 'fa-ranking-star', roles: [] },
    { id: 'importar', href: './importar.html', etiqueta: 'Importar Excel', icono: 'fa-file-arrow-up', roles: ['administrador', 'analista'] },
    { id: 'fichas-equipo', href: './fichas-equipo.html', etiqueta: 'Fichas técnicas', icono: 'fa-id-card', roles: [] },
    { id: 'biblioteca', href: './biblioteca.html', etiqueta: 'Biblioteca', icono: 'fa-book-open-reader', roles: [] },
    { id: 'usuarios', href: './usuarios.html', etiqueta: 'Usuarios', icono: 'fa-users-gear', roles: ['administrador'] }
  ],

  // ---------------------------------------------------------------------------
  // Catálogo Real de Áreas Operativas (sincronizado con activos_criticos y ciclos)
  // Nomenclatura canónica unificada: "AREA XX" para áreas de proceso planta y
  // códigos técnicos para sistemas eléctricos. Los alias históricos ("AR51",
  // "AR 51", "ÁREA 51", "Linea Electrica", etc.) se normalizan automáticamente
  // a su código real para garantizar cruce exacto en toda la suite.
  // ---------------------------------------------------------------------------
  areas: [
    { codigo: 'AREA 49', etiqueta: 'AREA 49', proceso: 'Transporte de Mineral y Correas 49', alias: ['AR49', 'AR 49', 'AR-49', 'AREA49', 'ÁREA 49', 'ÁREA49', '49', 'OM AR49'], subareas: [] },
    { codigo: 'AREA 50', etiqueta: 'AREA 50', proceso: 'Acopio, Alimentadores y Colectores de Polvo', alias: ['AR50', 'AR 50', 'AR-50', 'AREA50', 'ÁREA 50', 'ÁREA50', '50', 'OM AR50'], subareas: [] },
    { codigo: 'AREA 51', etiqueta: 'AREA 51', proceso: 'Chancado Primario y Transporte Primario', alias: ['AR51', 'AR 51', 'AR-51', 'AREA51', 'ÁREA 51', 'ÁREA51', '51', 'OM AR51'], subareas: [] },
    { codigo: 'AREA 52', etiqueta: 'AREA 52', proceso: 'Chancado Terciario (HPGR), Alimentadores y Correas', alias: ['AR52', 'AR 52', 'AR-52', 'AREA52', 'ÁREA 52', 'ÁREA52', '52', 'OM AR52'], subareas: [] },
    { codigo: 'AREA 53', etiqueta: 'AREA 53', proceso: 'Separación Magnética Primaria y Transporte', alias: ['AR53', 'AR 53', 'AR-53', 'AREA53', 'ÁREA 53', 'ÁREA53', '53', 'OM AR53'], subareas: [] },
    { codigo: 'AREA 54', etiqueta: 'AREA 54', proceso: 'Harneros de Clasificación y Correas', alias: ['AR54', 'AR 54', 'AR-54', 'AREA54', 'ÁREA 54', 'ÁREA54', '54', 'OM AR54'], subareas: [] },
    { codigo: 'AREA 55', etiqueta: 'AREA 55', proceso: 'Apilamiento, Rechazo y Correas de Descarga', alias: ['AR55', 'AR 55', 'AR-55', 'AREA55', 'ÁREA 55', 'ÁREA55', '55', 'OM AR55'], subareas: [] },
    { codigo: 'AREA 61', etiqueta: 'AREA 61', proceso: 'Planta de Beneficio, Tambores Magnéticos y Correas', alias: ['AR61', 'AR 61', 'AR-61', 'AREA61', 'ÁREA 61', 'ÁREA61', '61', 'OM AR61'], subareas: [] },
    { codigo: 'AREA 82', etiqueta: 'AREA 82', proceso: 'Chancado Secundario, Harneros Excitatrices y Tambores', alias: ['AR82', 'AR 82', 'AR-82', 'AREA82', 'ÁREA 82', 'ÁREA82', '82', 'OM AR82'], subareas: [] },
    { codigo: 'AREA 84', etiqueta: 'AREA 84', proceso: 'Carguío, Despacho de Concentrado y Correas', alias: ['AR84', 'AR 84', 'AR-84', 'AREA84', 'ÁREA 84', 'ÁREA84', '84', 'OM AR84'], subareas: [] },
    { codigo: 'LINEA ELECTRICA', etiqueta: 'LINEA ELECTRICA', proceso: 'Líneas Eléctricas de Media/Alta Tensión', alias: ['Linea Electrica', 'Línea Eléctrica', 'LINEA_ELECTRICA', 'LINEAELECTRICA'], subareas: [] },
    { codigo: 'LITR', etiqueta: 'LITR', proceso: 'Línea de Transmisión Eléctrica', alias: ['LINEA TRANSMISION', 'LÍNEA DE TRANSMISIÓN', 'LINEA DE TRANSMISION'], subareas: [] },
    { codigo: 'SSEE', etiqueta: 'SSEE', proceso: 'Subestaciones Eléctricas de Potencia', alias: ['SUBESTACION', 'SUBESTACIÓN', 'SUBESTACION ELECTRICA', 'SUBESTACIÓN ELÉCTRICA', 'S/E'], subareas: [] },
    { codigo: 'LIDB', etiqueta: 'LIDB', proceso: 'Línea de Distribución Eléctrica', alias: ['LINEA DISTRIBUCION', 'LÍNEA DE DISTRIBUCIÓN', 'LINEA DE DISTRIBUCION'], subareas: [] },
    { codigo: 'SEPT', etiqueta: 'SEPT', proceso: 'Subestación / Tap-Off Eléctrico', alias: ['SEP', 'SEP TAP-OFF', 'TAP-OFF'], subareas: [] }
  ],
  areaPorDefecto: 'PLANTA',

  // Catálogo central de modos de falla (ISO 14224) para Hallazgos, Paradas y Confiabilidad
  modosFallaIso14224: [
    'Rodamiento / Descanso',
    'Desalineación',
    'Desbalanceo',
    'Soltura mecánica',
    'Lubricación / Contaminación',
    'Sobrecalentamiento eléctrico',
    'Engranaje / Transmisión',
    'Cavitación / Flujo',
    'Desgaste estructural / Correas',
    'Instrumentación / Sensor',
    'Otro'
  ],

  // ---------------------------------------------------------------------------
  // Reglas operativas dinámicas por Área Real
  // Define qué técnicas, módulos, tipos de componentes, parámetros/umbrales y
  // plantillas base aplican cuando un activo MH pertenece a un área específica.
  // ---------------------------------------------------------------------------
  reglaAreaPorDefecto: {
    proceso: 'Operación General de Planta',
    cicloObjetivoDias: 28,
    requiereDynamox: true,
    modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
    tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
    tiposComponentePermitidos: ['vibracion', 'termografia', 'ultrasonido', 'aceite', 'inspeccion'],
    tipoComponentePorDefecto: 'vibracion',
    actividadCicloDefault: 'MONCON VIB Y TERMOGRAFÍA',
    parametrosUmbral: {
      vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.1 },
      termografia: { unidad: '°C', alerta: 70, critico: 85 },
      ultrasonido: { unidad: 'dB', alerta: 35, critico: 50 },
      aceite: { unidad: 'ppm', alerta: 80, critico: 120 },
      inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
    },
    componentesSugeridos: [
      { nombre: 'Motor Principal Lado Acople', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
      { nombre: 'Reductor / Descanso Motriz', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
      { nombre: 'Descanso / Caja Eléctrica (Térmico)', tipo: 'termografia', unidad: '°C', umbralAlerta: 70, umbralCritico: 85 }
    ]
  },
  reglasPorArea: {
    'AREA 49': {
      proceso: 'Transporte de Mineral y Correas 49',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.1 },
        termografia: { unidad: '°C', alerta: 70, critico: 85 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor Motriz Lado Acople', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Reductor Eje Entrada / Salida', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Descanso Polea Motriz / Cola', tipo: 'termografia', unidad: '°C', umbralAlerta: 70, umbralCritico: 85 }
      ]
    },
    'AREA 50': {
      proceso: 'Acopio, Alimentadores Vibratorios y Colectores de Polvo',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'ANALIS.VIBR/TERMOGR.MON.CORREA Y ALIM. EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.5 },
        termografia: { unidad: '°C', alerta: 70, critico: 85 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor / Ventilador Lado Acople', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.5 },
        { nombre: 'Reductor / Polea de Cola', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.5 },
        { nombre: 'Termografía Motor Alimentador', tipo: 'termografia', unidad: '°C', umbralAlerta: 70, umbralCritico: 85 }
      ]
    },
    'AREA 51': {
      proceso: 'Chancado Primario y Transporte Primario',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Ultrasonido / END', 'Lubricación / Fugas', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'ultrasonido', 'aceite', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'MON.ANALIS.VIB/TERMOGR.CHANC.1° Y CORREA EF_30D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 5.0, critico: 8.5 },
        termografia: { unidad: '°C', alerta: 75, critico: 90 },
        ultrasonido: { unidad: 'dB', alerta: 35, critico: 50 },
        aceite: { unidad: 'ppm', alerta: 90, critico: 120 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor Principal Lado Acople', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 5.0, umbralCritico: 8.5 },
        { nombre: 'Eje Piñón / Excéntrica Chancador', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 5.0, umbralCritico: 8.5 },
        { nombre: 'Sistema Lubricación / Descanso (T°)', tipo: 'termografia', unidad: '°C', umbralAlerta: 75, umbralCritico: 90 },
        { nombre: 'Unidad Hidráulica / Lubricación (Fe)', tipo: 'aceite', unidad: 'ppm', umbralAlerta: 90, umbralCritico: 120 }
      ]
    },
    'AREA 52': {
      proceso: 'Chancado Terciario (HPGR), Alimentadores y Correas',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Lubricación / Fugas', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'aceite', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'MON.ANALIS.VIBR/TERMOGRAF.HPGR Y CORREAS EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.5 },
        termografia: { unidad: '°C', alerta: 75, critico: 90 },
        aceite: { unidad: 'ppm', alerta: 80, critico: 120 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Descanso Rodillo Fijo / Móvil HPGR', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.5 },
        { nombre: 'Reductor Planetario Eje Alta', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.5 },
        { nombre: 'Temperatura Descansos / Reductor', tipo: 'termografia', unidad: '°C', umbralAlerta: 75, umbralCritico: 90 },
        { nombre: 'Aceite Reductor (Fe ppm)', tipo: 'aceite', unidad: 'ppm', umbralAlerta: 80, umbralCritico: 120 }
      ]
    },
    'AREA 53': {
      proceso: 'Separación Magnética Primaria y Transporte',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'MONCON VIB Y TERMG TAMBOR MAG EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.0, critico: 6.8 },
        termografia: { unidad: '°C', alerta: 68, critico: 82 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motorreductor Tambor Magnético', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.0, umbralCritico: 6.8 },
        { nombre: 'Descanso Lado Motriz / Libre Tambor', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.0, umbralCritico: 6.8 },
        { nombre: 'Termografía Descansos y Motor', tipo: 'termografia', unidad: '°C', umbralAlerta: 68, umbralCritico: 82 }
      ]
    },
    'AREA 54': {
      proceso: 'Harneros de Clasificación y Correas',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Ultrasonido / END', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'ultrasonido', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'ANALIS.VIBR/TERMOGR.HARNEROS Y CORREAS EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 6.5, critico: 10.5 },
        termografia: { unidad: '°C', alerta: 75, critico: 90 },
        ultrasonido: { unidad: 'dB', alerta: 35, critico: 50 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Excitatriz / Eje Vibratorio Lado Motriz', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 6.5, umbralCritico: 10.5 },
        { nombre: 'Motor Accionamiento / Polea Motriz', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Termografía Rodamientos Excitatriz', tipo: 'termografia', unidad: '°C', umbralAlerta: 75, umbralCritico: 90 }
      ]
    },
    'AREA 55': {
      proceso: 'Apilamiento, Rechazo y Correas de Descarga',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'ANALIS.VIBR/TERMOGR.MON.CORREA EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.1 },
        termografia: { unidad: '°C', alerta: 70, critico: 85 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor Principal Correa Lado Acople', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Reductor Eje Alta / Baja', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Descansos Polea Motriz / Cola', tipo: 'termografia', unidad: '°C', umbralAlerta: 70, umbralCritico: 85 }
      ]
    },
    'AREA 61': {
      proceso: 'Planta de Beneficio, Tambores Magnéticos y Correas',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'ANALIS.VIBR/TERMOGR.PLANTA BENEFICIO EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.1 },
        termografia: { unidad: '°C', alerta: 70, critico: 85 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor / Reductor Accionamiento', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Descanso Tambor / Polea Motriz', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Termografía Descansos y Caja Bornera', tipo: 'termografia', unidad: '°C', umbralAlerta: 70, umbralCritico: 85 }
      ]
    },
    'AREA 82': {
      proceso: 'Chancado Secundario, Harneros Excitatrices y Tambores Magnéticos',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Ultrasonido / END', 'Lubricación / Fugas', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'ultrasonido', 'aceite', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'MONCON VIB, TERMG Y END CHANC.2° / HARNEROS EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 5.5, critico: 9.0 },
        termografia: { unidad: '°C', alerta: 75, critico: 90 },
        ultrasonido: { unidad: 'dB', alerta: 32, critico: 48 },
        aceite: { unidad: 'ppm', alerta: 85, critico: 120 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor / Eje Contraeje Chancador 2°', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 5.5, umbralCritico: 9.0 },
        { nombre: 'Base Lado Motriz Excitatriz (END / Ultrasonido)', tipo: 'ultrasonido', unidad: 'dB', umbralAlerta: 32, umbralCritico: 48 },
        { nombre: 'Termografía Descansos y Lubricación', tipo: 'termografia', unidad: '°C', umbralAlerta: 75, umbralCritico: 90 }
      ]
    },
    'AREA 84': {
      proceso: 'Carguío, Despacho de Concentrado y Correas',
      cicloObjetivoDias: 28,
      requiereDynamox: true,
      modulosAplicables: ['ciclos', 'informes-om', 'dynamox', 'hallazgos', 'ruf-rul', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Vibraciones', 'Termografía', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['vibracion', 'termografia', 'inspeccion'],
      tipoComponentePorDefecto: 'vibracion',
      actividadCicloDefault: 'ANALIS.VIBR/TERMOGR.DESPACHO EF_28D',
      parametrosUmbral: {
        vibracion: { unidad: 'mm/s', alerta: 4.5, critico: 7.1 },
        termografia: { unidad: '°C', alerta: 70, critico: 85 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Motor Principal Correa Despacho', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Reductor / Polea Motriz', tipo: 'vibracion', unidad: 'mm/s', umbralAlerta: 4.5, umbralCritico: 7.1 },
        { nombre: 'Termografía Descansos', tipo: 'termografia', unidad: '°C', umbralAlerta: 70, umbralCritico: 85 }
      ]
    },
    SSEE: {
      proceso: 'Subestaciones Eléctricas de Potencia',
      cicloObjetivoDias: 28,
      requiereDynamox: false,
      modulosAplicables: ['ciclos', 'informes-om', 'hallazgos', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Termografía', 'Ultrasonido / END', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['termografia', 'ultrasonido', 'inspeccion'],
      tipoComponentePorDefecto: 'termografia',
      actividadCicloDefault: 'TERMOGRAFÍA Y ULTRASONIDO PATIO SSEE EF_30D',
      parametrosUmbral: {
        termografia: { unidad: '°C', alerta: 60, critico: 80 },
        ultrasonido: { unidad: 'dB', alerta: 25, critico: 40 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Transformador / Bushings AT-MT', tipo: 'termografia', unidad: '°C', umbralAlerta: 60, umbralCritico: 80 },
        { nombre: 'Celdas y Seccionadores (Efecto Corona)', tipo: 'ultrasonido', unidad: 'dB', umbralAlerta: 25, umbralCritico: 40 },
        { nombre: 'Inspección Aisladores y Puesta a Tierra', tipo: 'inspeccion', unidad: 'nivel', umbralAlerta: 2, umbralCritico: 3 }
      ]
    },
    'LINEA ELECTRICA': {
      proceso: 'Líneas Eléctricas de Media y Alta Tensión',
      cicloObjetivoDias: 90,
      requiereDynamox: false,
      modulosAplicables: ['ciclos', 'informes-om', 'hallazgos', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Termografía', 'Ultrasonido / END', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['termografia', 'ultrasonido', 'inspeccion'],
      tipoComponentePorDefecto: 'termografia',
      actividadCicloDefault: 'TERMOGRAFÍA LÍNEA ELÉCTRICA EF_3M',
      parametrosUmbral: {
        termografia: { unidad: '°C', alerta: 55, critico: 75 },
        ultrasonido: { unidad: 'dB', alerta: 25, critico: 40 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Grapas y Empalmes de Línea', tipo: 'termografia', unidad: '°C', umbralAlerta: 55, umbralCritico: 75 },
        { nombre: 'Cadenas de Aisladores (Descarga Parcial)', tipo: 'ultrasonido', unidad: 'dB', umbralAlerta: 25, umbralCritico: 40 }
      ]
    },
    LITR: {
      proceso: 'Línea de Transmisión Eléctrica',
      cicloObjetivoDias: 90,
      requiereDynamox: false,
      modulosAplicables: ['ciclos', 'informes-om', 'hallazgos', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Termografía', 'Ultrasonido / END', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['termografia', 'ultrasonido', 'inspeccion'],
      tipoComponentePorDefecto: 'termografia',
      actividadCicloDefault: 'TERMOGRAFÍA LÍNEA TRANSMISIÓN EF_3M',
      parametrosUmbral: {
        termografia: { unidad: '°C', alerta: 55, critico: 75 },
        ultrasonido: { unidad: 'dB', alerta: 25, critico: 40 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Conectores y Puentes de Transmisión', tipo: 'termografia', unidad: '°C', umbralAlerta: 55, umbralCritico: 75 },
        { nombre: 'Aislación de Estructuras (Ultrasonido)', tipo: 'ultrasonido', unidad: 'dB', umbralAlerta: 25, umbralCritico: 40 }
      ]
    },
    LIDB: {
      proceso: 'Línea de Distribución Eléctrica',
      cicloObjetivoDias: 90,
      requiereDynamox: false,
      modulosAplicables: ['ciclos', 'informes-om', 'hallazgos', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Termografía', 'Ultrasonido / END', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['termografia', 'ultrasonido', 'inspeccion'],
      tipoComponentePorDefecto: 'termografia',
      actividadCicloDefault: 'TERMOGRAFÍA LÍNEA DISTRIBUCIÓN EF_3M',
      parametrosUmbral: {
        termografia: { unidad: '°C', alerta: 55, critico: 75 },
        ultrasonido: { unidad: 'dB', alerta: 25, critico: 40 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Crucetas y Reconectadores (Termografía)', tipo: 'termografia', unidad: '°C', umbralAlerta: 55, umbralCritico: 75 },
        { nombre: 'Aisladores de Media Tensión', tipo: 'ultrasonido', unidad: 'dB', umbralAlerta: 25, umbralCritico: 40 }
      ]
    },
    SEPT: {
      proceso: 'Subestación / Tap-Off Eléctrico',
      cicloObjetivoDias: 90,
      requiereDynamox: false,
      modulosAplicables: ['ciclos', 'informes-om', 'hallazgos', 'control-sap', 'mapa-planta'],
      tecnicasAplicables: ['Termografía', 'Ultrasonido / END', 'Inspección Visual / Mecánica'],
      tiposComponentePermitidos: ['termografia', 'ultrasonido', 'inspeccion'],
      tipoComponentePorDefecto: 'termografia',
      actividadCicloDefault: 'TERMOGRAFÍA SEP TAP-OFF EF_3M',
      parametrosUmbral: {
        termografia: { unidad: '°C', alerta: 60, critico: 80 },
        ultrasonido: { unidad: 'dB', alerta: 25, critico: 40 },
        inspeccion: { unidad: 'nivel', alerta: 2, critico: 3 }
      },
      componentesSugeridos: [
        { nombre: 'Seccionador y Conexionado Tap-Off', tipo: 'termografia', unidad: '°C', umbralAlerta: 60, umbralCritico: 80 },
        { nombre: 'Aisladores y Pararrayos', tipo: 'ultrasonido', unidad: 'dB', umbralAlerta: 25, umbralCritico: 40 }
      ]
    }
  },

  // Estados unificados del cruce con el Ciclo Actual (usados en Mapa, Dynamox, Informes OM y Ciclos)
  estadosCicloActual: {
    PENDIENTE_EN_CICLO: {
      clave: 'PENDIENTE_EN_CICLO',
      etiqueta: 'Pendiente en Ciclo',
      corta: 'Pendiente',
      css: 'mp-chip mp-chip--warn',
      icono: 'fa-clock',
      orden: 0
    },
    NO_MEDIDO: {
      clave: 'NO_MEDIDO',
      etiqueta: 'No Medido',
      corta: 'No Medido',
      css: 'mp-chip mp-chip--neutral',
      icono: 'fa-ban',
      orden: 1
    },
    MEDIDO_EN_CICLO: {
      clave: 'MEDIDO_EN_CICLO',
      etiqueta: 'Medido en Ciclo',
      corta: 'Medido',
      css: 'mp-chip mp-chip--ok',
      icono: 'fa-circle-check',
      orden: 2
    }
  },

  // Mapa equipo -> área real canónica (cargado desde el perfil de la faena activa).
  // Si activos_criticos/{codigo}.area existe en Firebase, siempre prevalece.
  areaPorEquipo: FAENA_ACTIVA.areaPorEquipo || {},

  // ---------------------------------------------------------------------------
  // Técnicas de Monitoreo de Condición y equipos de medición asociados
  // Las técnicas son las que ya usan los formularios de hallazgos. Los
  // instrumentos son el catálogo base sugerido: ajustar instrumentos, marcas y
  // rangos según la planta destino.
  // ---------------------------------------------------------------------------
  tecnicas: [
    {
      clave: 'Vibraciones',
      etiqueta: 'Vibraciones',
      instrumentos: ['Acelerómetro / sensor de vibración', 'Colector de datos', 'Analizador de espectro (FFT)'],
      unidades: ['mm/s RMS', 'gE', 'Hz'],
      referencia: 'ISO 20816-3'
    },
    {
      clave: 'Termografía',
      etiqueta: 'Termografía',
      instrumentos: ['Cámara termográfica', 'Termómetro infrarrojo'],
      unidades: ['°C', 'ΔT'],
      referencia: 'Inspección térmica de apoyos y cajas'
    },
    {
      clave: 'Ultrasonido / END',
      etiqueta: 'Ultrasonido / END',
      instrumentos: ['Detector de ultrasonido', 'Tintas penetrantes', 'Equipo de END'],
      unidades: ['dB', 'Indicación visual'],
      referencia: 'Ensayos no destructivos'
    },
    {
      clave: 'Inspección Visual / Mecánica',
      etiqueta: 'Inspección Visual / Mecánica',
      instrumentos: ['Inspección visual', 'Herramienta manual', 'Registro fotográfico'],
      unidades: ['—'],
      referencia: 'Checklist de terreno'
    },
    {
      clave: 'Lubricación / Fugas',
      etiqueta: 'Lubricación / Fugas',
      instrumentos: ['Kit de muestreo de aceite', 'Analizador de partículas', 'Detector de fugas'],
      unidades: ['ppm', 'ISO 4406', 'PQ', '°C'],
      referencia: 'Análisis de aceite y ferrografía'
    }
  ],
  tecnicaPorDefecto: 'Inspección Visual / Mecánica',
  tecnicasPalabrasClave: {
    Termografía: ['temperatura', 'grados', '°c', 'termog', 'alza térmica'],
    Vibraciones: ['vibracion', 'envolvente', 'ge', 'espectro', 'armonicos', 'rms'],
    'Ultrasonido / END': ['ultrasond', 'ultrasonid', 'tintas', 'fisura', 'end'],
    'Lubricación / Fugas': ['fuga', 'aceite', 'lubric']
  },

  // ---------------------------------------------------------------------------
  // Diccionario de criticidad / semáforo
  // "prioridad": 3 = máxima atención, 0 = sin atención. "orden": 0 = primero
  // al ordenar listas (coherente con el sevOrder histórico de hallazgos).
  // "css" son las clases del semáforo definidas en css/theme.css.
  // ---------------------------------------------------------------------------
  criticidad: {
    NORMAL: {
      etiqueta: 'NORMAL',
      prioridad: 1,
      orden: 2,
      css: 'status-ok',
      icono: '🟢',
      descripcion: 'Dentro de ventana normal, sin acción inmediata.'
    },
    ALERTA: {
      etiqueta: 'ALERTA',
      prioridad: 2,
      orden: 1,
      css: 'status-warn',
      icono: '🟠',
      descripcion: 'Requiere seguimiento y planificación.'
    },
    CRITICO: {
      etiqueta: 'CRÍTICO',
      prioridad: 3,
      orden: 0,
      css: 'status-crit',
      icono: '🔴',
      descripcion: 'Prioridad de intervención inmediata.'
    },
    DETENIDO: {
      etiqueta: 'DETENIDO',
      prioridad: 0,
      orden: 3,
      css: 'status-neutral',
      icono: '⚪',
      descripcion: 'Fuera de línea, en reserva o sin ejecución; no genera urgencia.'
    }
  },
  // Correspondencia con los valores históricos guardados en Firebase.
  aliasCriticidad: {
    CRITICA: 'CRITICO',
    ALTA: 'ALERTA',
    MEDIA: 'ALERTA',
    VENCIDO: 'CRITICO',
    PROXIMO: 'ALERTA',
    ALDIA: 'NORMAL',
    SIN_MEDICION: 'NORMAL',
    FUERA_DE_LINEA: 'DETENIDO',
    STAND_BY: 'DETENIDO',
    RESUELTO: 'NORMAL',
    ACTIVO: 'ALERTA'
  },
  // Servicios de criticidad específicos de cada módulo (no reemplazan al diccionario).
  criticidadModulos: {
    hallazgos: {
      CRITICA: { etiqueta: '🔴 Crítica / Emergencia', prioridad: 3, orden: 0, css: 'status-crit', diasSeguimiento: 3 },
      ALTA: { etiqueta: '🟠 Alta (Alarma)', prioridad: 2, orden: 1, css: 'status-warn', diasSeguimiento: 7 },
      MEDIA: { etiqueta: '🟡 Media (Observación)', prioridad: 1, orden: 2, css: 'status-caution', diasSeguimiento: 15 }
    },
    ciclos: {
      VENCIDO: { etiqueta: '🔴 Vencidos (< 0 días)', prioridad: 3, orden: 0, css: 'status-crit' },
      PROXIMO: { etiqueta: '🟡 Próximos (0 a 7 días)', prioridad: 2, orden: 1, css: 'status-caution' },
      PROX_Y_VENC: { etiqueta: '⚠️ Próximos + Vencidos (≤ 7d)', prioridad: 2, orden: 1, css: 'status-warn' },
      SEGUIMIENTO: { etiqueta: '🟣 En Seguimiento (Ciclo ≠ 28D)', prioridad: 1, orden: 2, css: 'status-info' },
      ALDIA: { etiqueta: '🟢 Al día (> 7 días)', prioridad: 1, orden: 3, css: 'status-ok' },
      SIN_MEDICION: { etiqueta: '🔵 Sin ejecución registrada', prioridad: 0, orden: 4, css: 'status-info' },
      FUERA_DE_LINEA: { etiqueta: '⚪ Stand By / F/S (Plomo)', prioridad: 0, orden: 5, css: 'status-neutral' }
    },
    rufRul: {
      A: { etiqueta: 'ZONA A • BUENO', prioridad: 1, orden: 3, css: 'status-ok' },
      B: { etiqueta: 'ZONA B • PRECAUCIÓN', prioridad: 1, orden: 2, css: 'status-caution' },
      C: { etiqueta: 'ZONA C • ALERTA / RESTRINGIDA', prioridad: 2, orden: 1, css: 'status-warn' },
      D: { etiqueta: 'ZONA D • PELIGRO INMINENTE', prioridad: 3, orden: 0, css: 'status-crit' }
    }
  },

  // ---------------------------------------------------------------------------
  // Rutas / colecciones de Firebase Realtime Database
  // Nunca escribir estos nombres a mano en los módulos: usar CONFIG_PLANTA.firebase.
  // ---------------------------------------------------------------------------
  firebase: {
    colecciones: {
      hallazgos: 'moncon_hallazgos_v4',
      seguridadTerreno: 'moncon_seguridad_v1',
      hallazgosMediaStorage: 'hallazgos_media',
      hallazgosLegacy: 'moncon_hallazgos_v3',
      hallazgosMeta: 'moncon_hallazgos_meta_v4',
      ciclosRecords: 'moncon_ciclos_records_v3',
      ciclosRegistrosV2: 'ciclos_registros_v2',
      ciclosHuellasV2: 'ciclos_huellas_v2',
      ciclosConfig: 'moncon_ciclos_config_v3',
      rufRul: 'moncon_ruf_rul_v1',
      sensoresDynamox: 'moncon_sensores_dynamox_v1',
      dynamoxLecturasV2: 'dynamox_lecturas_v2',
      dynamoxHuellasV2: 'dynamox_huellas_v2',
      controlSap: 'moncon_control_sap_v1',
      sapOrdenesV2: 'sap_ordenes_v2',
      sapHuellasV2: 'sap_huellas_v2',
      medicionesTag: 'moncon_mediciones_tag_v1',
      analisisAceite: 'moncon_analisis_aceite_v1',
      aceiteMuestrasV2: 'aceite_muestras_v2',
      aceiteHuellasV2: 'aceite_huellas_v2',
      importaciones: 'importaciones',
      equiposResumen: 'equipos_resumen_v1',
      kpisPortal: 'kpis_portal_v1',
      heatmap8Sem: 'heatmap_8sem_v1',
      activosCriticos: 'activos_criticos',
      fichasEquipo: 'moncon_fichas_equipo_v1',
      historialInformes: 'historial_informes',
      configuracionIa: 'configuracion_ia',
      presencia: 'moncon_presencia_v1',
      auditoria: 'moncon_auditoria_v1',
      paradasPlanta: 'moncon_paradas_v1',
      roiConfig: 'moncon_roi_config_v1',
      usuarios: 'usuarios',
      roles: 'roles',
      solicitudes: 'solicitudes'
    },
    rutasDerivadas: {
      rufRulFallback: 'moncon_ciclos_config_v3/_ruf_rul',
      configuracionEquipo: (equipo) => `moncon_ciclos_config_v3/${equipo}`,
      perfilUsuario: (uid) => `usuarios/${uid}`,
      rolUsuario: (uid) => `roles/${uid}`,
      solicitudUsuario: (uid) => `solicitudes/${uid}`
    },
    clavesInternas: {
      rufRul: '_ruf_rul'
    },
    roles: ['administrador', 'analista', 'usuario'],
    reglaMh: {
      prefijo: _FAENA_COD.prefijo || 'MH',
      patron: _FAENA_COD.patron || '^MH\\d{3,6}[A-Z]?$',
      expresion: _FAENA_COD.expresion instanceof RegExp ? _FAENA_COD.expresion : new RegExp(_FAENA_COD.patron || '^MH\\d{3,6}[A-Z]?$'),
      ejemplo: _FAENA_COD.ejemplo || 'MH2704',
      descripcion: _FAENA_COD.descripcion || 'MH + 3 a 6 dígitos + letra opcional'
    },
    saneamientoId: /[.#$[\]/]/g
  },

  // ---------------------------------------------------------------------------
  // Configuración PWA Terreno (offline-first, multimedia, atajos y tips)
  // ---------------------------------------------------------------------------
  terreno: {
    modoStorage: 'spark_free', // 'spark_free': sin Firebase Storage; fotos y videos van a Cloudinary (abajo)
    // Cloudinary plan gratis (25 créditos/mes): originales de fotos y videos de Terreno y
    // de hallazgos creados en la web. Subida sin firma: no hay API secret en el cliente.
    // El preset "moncon-terreno" fija la carpeta y tiene "Disallow public ID" (no se manda public_id).
    // Sin cloudName/uploadPreset la RTDB guarda solo una miniatura ≤ 30 KB y el original
    // queda en el teléfono hasta que haya nube (subirOriginalesPendientes).
    cloudinary: {
      cloudName: 'bdxmtmit',
      uploadPreset: 'moncon-terreno',
      carpeta: 'cpf_terreno_hallazgos'
    },
    maxAdjuntos: 5,
    // Original de cada foto: 1024 px a calidad 0,70 (~80-110 KB por foto, medido con
    // fotos de planta) para que el plan gratis de Cloudinary no se llene.
    maxFotoPx: 1024,
    fotoCalidad: 0.70,
    thumbPx: 320,
    maxVideoMB: 80,
    maxVideoRtdbMB: 2.2,
    maxVideoSeg: 10,
    atajosSintomas: [
      'Ruido anormal en rodamiento',
      'Vibración elevada perceptible',
      'Temperatura elevada / punto caliente',
      'Fuga de aceite o lubricante',
      'Soltura mecánica / pernos flojos',
      'Desalineamiento visible',
      'Daño o desgaste en correa / polín',
      'Fuga de material o polvo excesivo',
      'Corrosión / daño estructural'
    ],
    tipsCriticidad: {
      CRITICO: 'Hallazgo CRÍTICO: toma una foto panorámica + una de detalle, agrega video corto si hay ruido/vibración y avisa de inmediato a Sala de Monitoreo.',
      ALERTA: 'Hallazgo en ALERTA: registra componente afectado, síntoma observable y evidencia clara para planificar seguimiento en próximo ciclo.',
      NORMAL: 'Condición NORMAL / Observación preventiva: ideal para dejar trazabilidad de inspección en terreno.',
      DETENIDO: 'Equipo DETENIDO: indica si la detención es programada o por falla para actualizar seguimiento en sala.'
    },
    tipsTecnica: {
      'Termografía': 'Tip Termografía: incluye una foto de contexto del componente y menciona si hay referencia de temperatura o diferencia térmica.',
      'Vibraciones': 'Tip Vibraciones: indica el punto/lado (motor, acople, reductor, lado libre/carga) y si el ruido es continuo o intermitente.',
      'Ultrasonido': 'Tip Ultrasonido: señala si escuchas golpe seco, fricción continua o fuga de aire/presión.',
      'Inspección Visual': 'Tip Inspección Visual: toma una foto general para ubicar el equipo y otra cercana al daño o fuga.',
      'Análisis de Aceite': 'Tip Lubricación: describe color/aspecto del aceite, nivel en visor o presencia de agua/contaminación.'
    }
  },

  // ---------------------------------------------------------------------------
  // Constantes operativas compartidas
  // ---------------------------------------------------------------------------
  operativo: {
    cicloEstandarDias: 28,
    umbralProximoDias: 7,
    presetsCicloDias: [7, 14, 15, 21, 30],
    rangoCicloDias: { min: 1, max: 365 },
    frecuenciasHallazgoDias: { CRITICA: 3, ALTA: 7, MEDIA: 15 },
    origenHallazgo: ['TERRENO', 'PLATAFORMA', 'SAP', 'EXTERNO'],
    periodosAnalisis: ['ALL', '12', '6', '3'],
    prefijos: { hallazgo: 'H-', avisoSap: 'A1 ', pms: 'PMS', cicloReporte: 'CIC-', rul: 'RUL-', dynamox: 'DYN-', sap: 'SAP-', informeOm: 'INF-OM-', espectroIa: 'ESP-IA-', mapaPlanta: 'MAPA-' },
    mapaPlanta: {
      centro: [_FAENA_UBI.lat, _FAENA_UBI.lon],
      zoomInicial: 17,
      zoomMax: 20,
      niveles: [
        { id: 3, codigo: '+3', etiqueta: 'Nivel +3', descripcion: 'Altura superior / Torres', tipo: 'esquematico', grupo: 'altura' },
        { id: 2, codigo: '+2', etiqueta: 'Nivel +2', descripcion: 'Plataformas superiores', tipo: 'esquematico', grupo: 'altura' },
        { id: 1, codigo: '+1', etiqueta: 'Nivel +1', descripcion: 'Primer nivel elevado', tipo: 'esquematico', grupo: 'altura' },
        { id: 0, codigo: '0', etiqueta: '0 Suelo', descripcion: 'Nivel Suelo / Exterior (Satélite)', tipo: 'satelital', grupo: 'suelo' },
        { id: -1, codigo: '-1', etiqueta: 'Nivel -1', descripcion: 'Subterráneo / Túneles N1', tipo: 'esquematico', grupo: 'subterraneo' },
        { id: -2, codigo: '-2', etiqueta: 'Nivel -2', descripcion: 'Subterráneo profundo / Fosos', tipo: 'esquematico', grupo: 'subterraneo' }
      ],
      esquematicoBounds: [[0, 0], [1000, 1400]]
    },
    formatoFechaNegocio: 'dd-mm-aa',
    horasPorAnio: 8760,
    umbralColapsoVelocidad: 25.0,
    limitesIso: {
      group1: { rigid: { ab: 2.3, bc: 4.5, cd: 7.1 }, flexible: { ab: 3.5, bc: 7.1, cd: 11.0 } },
      group2: { rigid: { ab: 1.4, bc: 2.8, cd: 4.5 }, flexible: { ab: 2.3, bc: 4.5, cd: 7.1 } }
    },
    metricasAceite: {
      fe_ppm: { etiqueta: 'Fe', nombre: 'Hierro', unidad: 'ppm', umbral: 120 },
      al_ppm: { etiqueta: 'Al', nombre: 'Aluminio', unidad: 'ppm', umbral: 25 },
      si_ppm: { etiqueta: 'Si', nombre: 'Silicio', unidad: 'ppm', umbral: 25 },
      cu_ppm: { etiqueta: 'Cu', nombre: 'Cobre', unidad: 'ppm', umbral: 50 },
      cr_ppm: { etiqueta: 'Cr', nombre: 'Cromo', unidad: 'ppm', umbral: 20 },
      pb_ppm: { etiqueta: 'Pb', nombre: 'Plomo', unidad: 'ppm', umbral: 40 },
      iso6_code: { etiqueta: 'ISO 6µm', nombre: 'ISO 4406 >6µm', unidad: 'código', umbral: 19 },
      iso14_code: { etiqueta: 'ISO 14µm', nombre: 'ISO 4406 >14µm', unidad: 'código', umbral: 16 },
      pq_index: { etiqueta: 'PQ', nombre: 'Índice PQ', unidad: 'índice', umbral: 85 }
    },
    palabrasStandBy: ['f/s', 'fuera de servicio', 'fuera de linea', 'fuera de línea', 'detenido', 'detenida', 'reserva', 'stand by', 'standby', 'desarmado', 'desenergizado']
  },

  // ---------------------------------------------------------------------------
  // Pancha — Asistente de Diagnóstico CPF (100 % Open Source vía Worker Proxy)
  // Cero API keys en cliente/Firebase. Las claves viven solo como secrets en
  // Cloudflare Worker (moncon-pancha-proxy).
  // ---------------------------------------------------------------------------
  pancha: {
    nombre: 'Pancha',
    subtitulo: 'Asistente de Diagnóstico CPF',
    mensajeFalloTotal: 'Problemas con el asistente',
    timeoutPorRutaMs: 22000,
    timeoutLocalMs: 2500,
    rutaFirebaseConfig: 'configuracion_ia/pancha',
    workerName: 'moncon-pancha-proxy',
    workerUrl: '',
    ollamaLocal: {
      habilitado: false,
      endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
      modelo: 'qwen2.5:7b-instruct',
      timeoutMs: 2500
    },
    severidadesValidas: ['NORMAL', 'ALERTA', 'CRITICO', 'DETENIDO'],
    mapeoEspecialista: {
      lubricantes: ['lubricacion', 'lubricación', 'lubricante', 'aceite', 'tribologia', 'tribología', 'fuga', 'fugas', 'grasa', 'viscosidad', 'iso 4406', 'pq'],
      vibraciones: ['vibracion', 'vibración', 'vibraciones', 'espectro', 'espectral', 'dynamox', 'rodamiento', 'desbalanceo', 'desalineamiento', 'soltura', 'mm/s', 'rms'],
      termografia: ['termografia', 'termografía', 'termico', 'térmico', 'temperatura', 'punto caliente', 'electrico', 'eléctrico', 'ssee', 'litr', 'lidb', 'sept', 'linea electrica', 'aislador', 'tablero', 'motor electrico']
    },
    cascadaPorDefecto: [
      { id: 'local_ollama', proveedor: 'ollama_local', nivel: 1, prioridad: 10, habilitado: false, soportaVision: false, endpoint: 'http://127.0.0.1:11434/v1/chat/completions', modelo: 'qwen2.5:7b-instruct', timeoutMs: 2500 },
      { id: 'groq_gpt_oss_120b', proveedor: 'groq', nivel: 2, prioridad: 20, habilitado: true, soportaVision: false, modelo: 'openai/gpt-oss-120b' },
      { id: 'groq_gpt_oss_20b', proveedor: 'groq', nivel: 2, prioridad: 22, habilitado: true, soportaVision: false, modelo: 'openai/gpt-oss-20b' },
      { id: 'groq_qwen38_27b', proveedor: 'groq', nivel: 2, prioridad: 24, habilitado: true, soportaVision: false, modelo: 'qwen/qwen3.8-27b' },
      { id: 'cf_workers_ai_gpt_oss_20b', proveedor: 'workers_ai', nivel: 3, prioridad: 30, habilitado: true, soportaVision: false, modelo: '@cf/openai/gpt-oss-20b' },
      { id: 'openrouter_gemma4_31b', proveedor: 'openrouter', nivel: 4, prioridad: 40, habilitado: true, soportaVision: true, modelo: 'google/gemma-4-31b-it:free' },
      { id: 'openrouter_gemma4_26b', proveedor: 'openrouter', nivel: 4, prioridad: 44, habilitado: true, soportaVision: true, modelo: 'google/gemma-4-26b-a4b-it:free' }
    ]
  },

  // Catálogos que ya tienen dueño: se referencian, no se copian.
  fuentes: {
    maquinas: { archivo: 'js/biblioteca-contenido.js', export: 'MACHINES' },
    conocimiento: { archivo: 'js/biblioteca-contenido.js', export: 'KNOWLEDGE' },
    tema: { archivo: 'css/tremor.css', selector: 'html[data-ui="tremor"] / .dark' },
    pdf: { archivo: 'js/pdf-report.js', export: 'generateCorporatePdf' },
    navegacion: { archivo: 'js/ui.js', api: 'window.MonconUI' },
    cruceAreasCiclos: { archivo: 'js/ciclos-sync.js', export: 'evaluarCicloPorArea' }
  }
};

// ============================================================================
// UTILIDADES CENTRALIZADAS DE ÁREAS REALES Y REGLAS POR ÁREA (PURAS, SIN DOM)
// ============================================================================

function limpiarClaveArea(texto) {
  return String(texto == null ? '' : texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

const MAPA_ALIAS_AREAS = (() => {
  const m = new Map();
  (CONFIG_PLANTA.areas || []).forEach((item) => {
    const cod = limpiarClaveArea(item.codigo);
    if (!cod) return;
    m.set(cod, item.codigo);
    m.set(cod.replace(/[^A-Z0-9]/g, ''), item.codigo);
    if (item.etiqueta) {
      const et = limpiarClaveArea(item.etiqueta);
      m.set(et, item.codigo);
      m.set(et.replace(/[^A-Z0-9]/g, ''), item.codigo);
    }
    (item.alias || []).forEach((al) => {
      const cleanAl = limpiarClaveArea(al);
      if (!cleanAl) return;
      m.set(cleanAl, item.codigo);
      m.set(cleanAl.replace(/[^A-Z0-9]/g, ''), item.codigo);
    });
  });
  return m;
})();

const VALORES_SIN_AREA = new Set([
  '', 'S/A', 'SA', 'SIN AREA', 'SIN_AREA', 'SIN DATO', 'SIN VALOR', 'S/D', 'S/I',
  'N/A', 'NA', 'NULL', 'UNDEFINED', 'NAN', 'INVALID DATE', 'NONE', 'TBD', '-'
]);

const RE_AREA_OFICIAL_NUM = /^AREA\s+\d{2,3}[A-Z]?$/;
const RE_TEXTO_BASURA_AREA = /INVALID\s*DATE|SIN\s*VALOR|\bMH\d{3,6}[A-Z]?\b|^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/;

/**
 * Devuelve true únicamente si `rawArea` corresponde a un área oficial de planta
 * (definida en `CONFIG_PLANTA.areas` o con formato `AREA XX`). Rechaza valores
 * genéricos/corruptos como `'PLANTA'`, `'INVALID DATE'` o descripciones de equipos.
 */
export function esAreaOficialPlanta(rawArea) {
  const clean = limpiarClaveArea(rawArea);
  if (!clean || VALORES_SIN_AREA.has(clean) || RE_TEXTO_BASURA_AREA.test(clean)) return false;
  if (MAPA_ALIAS_AREAS.has(clean)) return true;
  const compact = clean.replace(/[^A-Z0-9]/g, '');
  if (MAPA_ALIAS_AREAS.has(compact)) return true;
  return RE_AREA_OFICIAL_NUM.test(clean);
}

/**
 * Normaliza cualquier variante histórica o de terreno ("AR51", "AR 51",
 * "ÁREA 51", "AREA51", "Linea Electrica", etc.) al nombre real unificado
 * ("AREA 51", "LINEA ELECTRICA", etc.). Rechaza textos corruptos o códigos MH
 * y, si se entrega `mhCode`, resuelve el área real desde `CONFIG_PLANTA.areaPorEquipo`.
 */
export function normalizarAreaPlanta(rawArea, mhCode = '') {
  const clean = limpiarClaveArea(rawArea);
  if (clean && !VALORES_SIN_AREA.has(clean)) {
    if (MAPA_ALIAS_AREAS.has(clean)) return MAPA_ALIAS_AREAS.get(clean);
    const compact = clean.replace(/[^A-Z0-9]/g, '');
    if (MAPA_ALIAS_AREAS.has(compact)) return MAPA_ALIAS_AREAS.get(compact);

    // Cualquier variante numérica ARxx / AREA xx / ÁREA-xx -> "AREA XX"
    const numMatch = clean.match(/^(?:OM\s+)?(?:AR|AREA)[\s\-_]*0*(\d{2,3}[A-Z]?)$/);
    if (numMatch) {
      const candidate = `AREA ${numMatch[1]}`;
      return MAPA_ALIAS_AREAS.get(candidate) || candidate;
    }

    // Si el texto contiene embebido un código ARxx o AREA xx (ej. "GRUPO AR51")
    const embMatch = clean.match(/\b(?:AR|AREA)[\s\-_]*0*(\d{2,3}[A-Z]?)\b/);
    if (embMatch) {
      const candidate = `AREA ${embMatch[1]}`;
      return MAPA_ALIAS_AREAS.get(candidate) || candidate;
    }

    if (!RE_TEXTO_BASURA_AREA.test(clean)) return clean;
  }

  const mh = String(mhCode || '').trim().toUpperCase();
  if (mh && CONFIG_PLANTA.areaPorEquipo[mh]) {
    return normalizarAreaPlanta(CONFIG_PLANTA.areaPorEquipo[mh]);
  }
  return '';
}

/**
 * Resuelve el área real maestra de un equipo MH:
 *   1. activos_criticos/{MH}.area (solo si es área oficial de planta)
 *   2. fallbackArea proporcionada por el registro/formulario (solo si es área oficial)
 *   3. CONFIG_PLANTA.areaPorEquipo[MH]
 *   4. CONFIG_PLANTA.areaPorDefecto ('PLANTA')
 */
export function resolverAreaRealEquipo(mhCode, fallbackArea = '', activosCriticosMap = null) {
  const mh = String(mhCode || '').trim().toUpperCase();
  if (mh && activosCriticosMap && typeof activosCriticosMap === 'object') {
    const asset = activosCriticosMap[mh];
    const assetAreaRaw = asset && typeof asset === 'object' ? asset.area : '';
    const normAsset = normalizarAreaPlanta(assetAreaRaw);
    if (esAreaOficialPlanta(normAsset)) {
      return normAsset;
    }
  }

  const normFallback = normalizarAreaPlanta(fallbackArea);
  if (esAreaOficialPlanta(normFallback)) {
    return normFallback;
  }

  if (mh && CONFIG_PLANTA.areaPorEquipo[mh]) {
    return normalizarAreaPlanta(CONFIG_PLANTA.areaPorEquipo[mh]);
  }

  return normFallback || CONFIG_PLANTA.areaPorDefecto || 'PLANTA';
}

/**
 * Devuelve las reglas operativas dinámicas aplicables a un área real
 * (fusionadas con reglaAreaPorDefecto para cubrir cualquier área nueva).
 */
export function obtenerReglasArea(rawArea) {
  const area = normalizarAreaPlanta(rawArea) || CONFIG_PLANTA.areaPorDefecto;
  const base = CONFIG_PLANTA.reglaAreaPorDefecto;
  const especifica = (CONFIG_PLANTA.reglasPorArea && CONFIG_PLANTA.reglasPorArea[area]) || null;
  if (!especifica) {
    return {
      area,
      esCatalogoBase: false,
      ...base,
      parametrosUmbral: { ...base.parametrosUmbral },
      componentesSugeridos: base.componentesSugeridos.map((c) => ({ ...c }))
    };
  }
  return {
    area,
    esCatalogoBase: true,
    ...base,
    ...especifica,
    parametrosUmbral: {
      ...base.parametrosUmbral,
      ...especifica.parametrosUmbral
    },
    componentesSugeridos: Array.isArray(especifica.componentesSugeridos)
      ? especifica.componentesSugeridos.map((c) => ({ ...c }))
      : base.componentesSugeridos.map((c) => ({ ...c }))
  };
}

function compararCodigosArea(a, b) {
  const ma = String(a).match(/^AREA\s+(\d+)/);
  const mb = String(b).match(/^AREA\s+(\d+)/);
  if (ma && mb) {
    const diff = Number(ma[1]) - Number(mb[1]);
    if (diff !== 0) return diff;
  } else if (ma) {
    return -1;
  } else if (mb) {
    return 1;
  }
  return String(a).localeCompare(String(b), 'es');
}

/**
 * Construye el catálogo sincronizado y validado de áreas reales combinando
 * CONFIG_PLANTA.areas con todas las áreas reales presentes en activos_criticos
 * y en registros operativos adicionales.
 */
export function obtenerCatalogoAreas(activosCriticosMap = null, areasAdicionales = []) {
  const map = new Map();

  (CONFIG_PLANTA.areas || []).forEach((item) => {
    const codigo = normalizarAreaPlanta(item.codigo);
    if (!codigo) return;
    map.set(codigo, {
      codigo,
      etiqueta: item.etiqueta || codigo,
      proceso: item.proceso || obtenerReglasArea(codigo).proceso,
      enCatalogoPlanta: true,
      totalActivosCriticos: 0,
      reglas: obtenerReglasArea(codigo)
    });
  });

  if (activosCriticosMap && typeof activosCriticosMap === 'object') {
    const mhRegex = CONFIG_PLANTA.firebase.reglaMh.expresion;
    Object.entries(activosCriticosMap).forEach(([mhKey, val]) => {
      const mh = String(mhKey || '').trim().toUpperCase();
      if (!mhRegex.test(mh) || !val || typeof val !== 'object') return;
      const codigo = resolverAreaRealEquipo(mh, val.area, activosCriticosMap);
      if (!esAreaOficialPlanta(codigo)) return;
      if (!map.has(codigo)) {
        const reglas = obtenerReglasArea(codigo);
        map.set(codigo, {
          codigo,
          etiqueta: codigo,
          proceso: reglas.proceso,
          enCatalogoPlanta: false,
          totalActivosCriticos: 0,
          reglas
        });
      }
      map.get(codigo).totalActivosCriticos += 1;
    });
  }

  (Array.isArray(areasAdicionales) ? areasAdicionales : []).forEach((raw) => {
    const codigo = normalizarAreaPlanta(raw);
    if (!codigo || codigo === 'ALL' || !esAreaOficialPlanta(codigo)) return;
    if (!map.has(codigo)) {
      const reglas = obtenerReglasArea(codigo);
      map.set(codigo, {
        codigo,
        etiqueta: codigo,
        proceso: reglas.proceso,
        enCatalogoPlanta: false,
        totalActivosCriticos: 0,
        reglas
      });
    }
  });

  return Array.from(map.values()).sort((x, y) => compararCodigosArea(x.codigo, y.codigo));
}

// Exponer utilidades también dentro de CONFIG_PLANTA para acceso unificado
Object.assign(CONFIG_PLANTA, {
  esAreaOficialPlanta,
  normalizarAreaPlanta,
  resolverAreaRealEquipo,
  obtenerReglasArea,
  obtenerCatalogoAreas,
  esCodigoEquipoValido,
  normalizarCodigoEquipoFaena,
  tenantPath,
  tenantCacheKey,
  esModuloActivo,
  obtenerUbicacionFaena,
  obtenerCatalogoProblemas
});

if (typeof window !== 'undefined') {
  window.CONFIG_PLANTA = CONFIG_PLANTA;
}

export default CONFIG_PLANTA;
