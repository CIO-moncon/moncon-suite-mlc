// Datos de prueba pequeños: alcanzan para que cada módulo dibuje algo.
const hoy = new Date().toISOString().slice(0, 10);
export const DATOS_PRUEBA = {
  usuarios: { 'u-prueba': { activo: true, nombre: 'Usuario de prueba', email: 'prueba@ndtcpf.cl' } },
  roles: { 'u-prueba': { rol: 'administrador' } },
  activos_criticos: {
    MH2704: { mh: 'MH2704', area: 'AREA 52', descripcion: 'Correa 2704', criticidad: 'ALERTA', componentes: [{ nombre: 'Reductor', estado: 'CRITICO' }, { nombre: 'Motor' }] },
    MH2501: { mh: 'MH2501', area: 'AREA 51', descripcion: 'Chancador primario', criticidad: 'NORMAL' }
  },
  equipos_resumen_v1: {
    MH2704: { mh: 'MH2704', area: 'AREA 52', ultimaMedicion: hoy, ultimoNivel: 'ALERTA', actualizadoEn: Date.now() },
    MH2501: { mh: 'MH2501', area: 'AREA 51', ultimaMedicion: hoy, ultimoNivel: 'NORMAL', actualizadoEn: Date.now() }
  },
  moncon_hallazgos_v4: {
    h1: { equipo: 'MH2704', area: 'AREA 52', criticidad: 'ALERTA', descripcion: 'Vibración alta en reductor', fecha: hoy, estado: 'ACTIVO', tecnica: 'VIBRACION' }
  },
  ciclos_registros_v2: {
    r1: { e: 'MH2704', a: 'AREA 52', fp: hoy, fechaIso: hoy, fe: hoy, r: 1, tp: 'Programada', ac: 'Medir vibraciones', actualizadoEn: Date.now() },
    r2: { e: 'MH2501', a: 'AREA 51', fp: hoy, fechaIso: hoy, fe: '', r: 0, tp: 'Programada', ac: 'END a ejes', m: 'Se reprogramará', actualizadoEn: Date.now() }
  }
};
