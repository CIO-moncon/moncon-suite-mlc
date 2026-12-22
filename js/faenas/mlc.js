// ============================================================================
// js/faenas/mlc.js — Perfil de Faena: Mina Los Colorados (CMP / CPF)
// ============================================================================
import { AREA_POR_EQUIPO_MLC } from './mlc-equipos.js?v=2026-12-22g';

export const FAENA_MLC = {
  id: 'mlc',
  // Namespace vacío = mantiene la raíz RTDB actual sin migración destructiva
  firebaseNamespace: '',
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
    dominioCorreo: '@ndtcpf.cl'
  },
  ubicacion: {
    lat: -28.29083,
    lon: -70.81222,
    solarLat: -28.58,
    solarLon: -70.76,
    zonaHoraria: 'America/Santiago',
    ciudad: 'Vallenar'
  },
  codigoEquipo: {
    prefijo: 'MH',
    patron: '^MH\\d{3,6}[A-Z]?$',
    expresion: /^MH\d{3,6}[A-Z]?$/,
    ejemplo: 'MH2704',
    descripcion: 'MH + 3 a 6 dígitos + letra opcional'
  },
  modulosActivos: '*',
  catalogoProblemas: [
    { id: 'rodamiento', nombre: 'Daño en rodamiento (BPFO/BPFI/BSF/FTF)', disciplina: 'Vibraciones', severidadBase: 'ALERTA', norma: 'ISO 20816-3' },
    { id: 'desbalanceo', nombre: 'Desbalanceo dinámico (1X radial)', disciplina: 'Vibraciones', severidadBase: 'ALERTA', norma: 'ISO 20816-3' },
    { id: 'desalineamiento', nombre: 'Desalineamiento de eje/acople (1X/2X axial)', disciplina: 'Vibraciones', severidadBase: 'ALERTA', norma: 'ISO 20816-3' },
    { id: 'soltura', nombre: 'Soltura mecánica / pernos de anclaje', disciplina: 'Vibraciones', severidadBase: 'ALERTA', norma: 'ISO 20816-3' },
    { id: 'lubricacion', nombre: 'Desgaste metálico o contaminación en aceite', disciplina: 'Lubricación / Fugas', severidadBase: 'ALERTA', norma: 'ISO 4406 / ASTM D7720' },
    { id: 'sobretemperatura', nombre: 'Alza térmica en descanso o conexión eléctrica', disciplina: 'Termografía', severidadBase: 'ALERTA', norma: 'ISO 18434-1 / NETA' },
    { id: 'correa_polin', nombre: 'Daño en correa transportadora o polín', disciplina: 'Inspección Visual / Mecánica', severidadBase: 'ALERTA', norma: 'Inspección de terreno' },
    { id: 'fisura_end', nombre: 'Fisura o indicación estructural (END/Ultrasonido)', disciplina: 'Ultrasonido / END', severidadBase: 'CRITICO', norma: 'END / ASTM' }
  ],
  areaPorEquipo: AREA_POR_EQUIPO_MLC
};
