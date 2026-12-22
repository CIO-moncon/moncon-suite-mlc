// ============================================================================
// js/faenas/plantilla-nueva-faena.js — Plantilla de Faena Industrial Demo
// ----------------------------------------------------------------------------
// Muestra cómo habilitar una nueva planta o cliente 100 % open source con:
//   - Códigos de equipo propios (EQ-101 en lugar de equipos históricos)
//   - Áreas y catálogo de problemas propios
//   - Subconjunto selectivo de módulos activos
//   - Namespace RTDB e IndexedDB aislado
// Uso en pruebas: abrir index.html?faena=faena-demo
// ============================================================================

export const FAENA_DEMO = {
  id: 'faena-demo',
  firebaseNamespace: 'faenas/faena-demo',
  identidad: {
    planta: 'Planta Concentradora Demo',
    faena: 'Faena Norte Demo',
    organizacion: 'Confiabilidad Demo SpA',
    unidad: 'Operaciones',
    logo: './assets/logo-cpf.png',
    subtitulo: 'Monitoreo de condiciones multi-faena',
    lema: 'Suite CBM',
    equipo: 'Equipo Confiabilidad',
    desarrollador: 'MONCON Suite',
    dominioCorreo: '@planta-demo.cl'
  },
  ubicacion: {
    lat: -23.65,
    lon: -70.4,
    solarLat: -23.65,
    solarLon: -70.4,
    zonaHoraria: 'America/Santiago',
    ciudad: 'Antofagasta'
  },
  codigoEquipo: {
    prefijo: 'EQ-',
    patron: '^EQ-\\d{3,5}[A-Z]?$',
    expresion: /^EQ-\d{3,5}[A-Z]?$/,
    ejemplo: 'EQ-101',
    descripcion: 'EQ- + 3 a 5 dígitos + letra opcional'
  },
  modulosActivos: [
    'portal',
    'ciclos',
    'hallazgos',
    'terreno',
    'informes-om',
    'centro-operaciones',
    'biblioteca',
    'usuarios'
  ],
  areas: [
    { codigo: 'CHANCADO', etiqueta: 'CHANCADO', proceso: 'Chancado Primario y Secundario', alias: ['CH1', 'CH2'], subareas: [] },
    { codigo: 'MOLIENDA', etiqueta: 'MOLIENDA', proceso: 'Molinos SAG y Bolas', alias: ['SAG', 'BOLAS'], subareas: [] },
    { codigo: 'FLOTACION', etiqueta: 'FLOTACION', proceso: 'Celdas y Bombas de Pulpa', alias: ['FLOT'], subareas: [] }
  ],
  catalogoProblemas: [
    { id: 'revestimiento_molino', nombre: 'Desgaste acelerado de revestimiento de molino', disciplina: 'Inspección Visual / Mecánica', severidadBase: 'ALERTA', norma: 'Estándar Planta' },
    { id: 'sello_bomba_pulpa', nombre: 'Fuga o daño en sello mecánico bomba de pulpa', disciplina: 'Lubricación / Fugas', severidadBase: 'ALERTA', norma: 'Inspección de terreno' },
    { id: 'desalineamiento_acople', nombre: 'Desalineamiento de acople motor-reductor', disciplina: 'Vibraciones', severidadBase: 'ALERTA', norma: 'ISO 20816-3' }
  ],
  areaPorEquipo: {
    'EQ-101': 'CHANCADO',
    'EQ-201': 'MOLIENDA',
    'EQ-301': 'FLOTACION'
  }
};
