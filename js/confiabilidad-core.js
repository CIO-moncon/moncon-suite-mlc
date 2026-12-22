// ============================================================================
// js/confiabilidad-core.js — Motor puro de Confiabilidad, Bad Actors y ROI
// ----------------------------------------------------------------------------
// Calcula en código determinista (sin costo externo):
//   - Pareto de Bad Actors y Modos de Falla ISO 14224
//   - MTBF aproximado por familia de equipos
//   - ROI / Valor MONCON de Fallas Evitadas + Lead Time P-F promedio
//   - Salud Tribológica por área (ISO 4406 / desgaste / contaminación)
// ============================================================================

export const TARIFAS_HORA_DEFECTO = {
  default: 4500,
  'AREA 51': 8500,
  'AREA 52': 8500,
  'AREA 53': 6500,
  'AREA 54': 5500,
  'AREA 55': 5000,
  'AREA 61': 6000,
  'AREA 82': 7000,
  'AREA 84': 5500
};

function norm(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function clasificarFamiliaEquipo(descripcion = '', componente = '', area = '') {
  const t = norm(`${descripcion} ${componente} ${area}`);
  if (/hpgr|molino|sag|bolas/.test(t)) return 'Molinos / HPGR';
  if (/chancad|triturad|cono|mandibula/.test(t)) return 'Chancadores';
  if (/correa|faja|alimentad|apilad|polea/.test(t)) return 'Correas / Alimentadores';
  if (/harner|criba|zarand/.test(t)) return 'Harneros';
  if (/bomba|hidrocicl/.test(t)) return 'Bombas';
  if (/reductor|engran|caja|transmis|tambor/.test(t)) return 'Reductores / Transmisión';
  if (/ssee|litr|lidb|sept|tablero|transformad|electric|breaker|cable/.test(t)) return 'Sistemas Eléctricos';
  if (/ventilad|colector|soplad|extractor/.test(t)) return 'Ventiladores / Colectores';
  return 'Otros';
}

export function inferirModoFallaIso14224(hallazgo = {}) {
  if (hallazgo && hallazgo.modoFalla && String(hallazgo.modoFalla).trim()) {
    return String(hallazgo.modoFalla).trim();
  }
  const t = norm(`${hallazgo.descripcion || ''} ${hallazgo.componente || ''} ${hallazgo.tecnica || ''}`);
  if (/rodamiento|bpfo|bpfi|descanso|jaula|pista|cojinete/.test(t)) return 'Rodamiento / Descanso';
  if (/desaline|acople|axial/.test(t)) return 'Desalineación';
  if (/desbalance|1x/.test(t)) return 'Desbalanceo';
  if (/soltura|holgura|perno|base|anclaje/.test(t)) return 'Soltura mecánica';
  if (/aceite|lubric|grasa|fuga|viscos|silice|agua|iso\s*4406|particul/.test(t)) return 'Lubricación / Contaminación';
  if (/termograf|punto\s*caliente|fase|empalme|electric|delta\s*t|sobrecalent/.test(t)) return 'Sobrecalentamiento eléctrico';
  if (/engran|gmf|diente|reductor/.test(t)) return 'Engranaje / Transmisión';
  if (/cavitac|flujo|sello|bomba/.test(t)) return 'Cavitación / Flujo';
  if (/sensor|bateria|gateway|dynamox/.test(t)) return 'Instrumentación / Sensor';
  if (/correa|polea|desgaste|polin/.test(t)) return 'Desgaste estructural / Correas';
  return 'Otro';
}

function esCerrado(h) {
  const st = String((h && (h.estado || h.condicion)) || 'ACTIVO').toUpperCase();
  return st === 'RESUELTO' || st === 'CERRADO' || st === 'ATENDIDO' || st === 'EJECUTADO' || st === 'NORMALIZADO';
}

function horasDefectoPorSeveridad(sev) {
  const s = String(sev || '').toUpperCase();
  if (s === 'CRITICA' || s === 'CRITICO' || s === 'A2') return 8;
  if (s === 'ALTA' || s === 'ALERTA' || s === 'A1') return 4;
  return 2;
}

function diasEntre(desdeStr, hastaStr) {
  const d1 = Date.parse(`${String(desdeStr || '').slice(0, 10)}T00:00:00Z`);
  const d2 = Date.parse(`${String(hastaStr || '').slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return null;
  return Math.max(0, Math.round((d2 - d1) / 86400000));
}

export function calcularBadActors(hallazgos = [], activos = {}) {
  const list = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || []))
    .filter((h) => h && typeof h === 'object' && /^MH\d{3,6}[A-Z]?$/i.test(String(h.equipo || '').trim()));

  const eqMap = new Map();
  const modoMap = new Map();

  for (const h of list) {
    const mh = String(h.equipo).trim().toUpperCase();
    const modo = inferirModoFallaIso14224(h);
    const area = String(h.area || (activos[mh] && activos[mh].area) || 'PLANTA').toUpperCase();
    const activo = !esCerrado(h);
    const critico = /CRITIC/i.test(String(h.severidad || ''));

    if (!eqMap.has(mh)) {
      eqMap.set(mh, { mh, area, total: 0, activos: 0, criticos: 0, modos: new Map() });
    }
    const e = eqMap.get(mh);
    e.total += 1;
    if (activo) e.activos += 1;
    if (critico) e.criticos += 1;
    e.modos.set(modo, (e.modos.get(modo) || 0) + 1);

    modoMap.set(modo, (modoMap.get(modo) || 0) + 1);
  }

  const topEquipos = Array.from(eqMap.values())
    .map((e) => {
      const modoPrincipal = Array.from(e.modos.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Otro';
      return {
        mh: e.mh,
        area: e.area,
        total: e.total,
        activos: e.activos,
        criticos: e.criticos,
        modoPrincipal
      };
    })
    .sort((a, b) => b.total - a.total || b.criticos - a.criticos || a.mh.localeCompare(b.mh))
    .slice(0, 10);

  const totalModos = Array.from(modoMap.values()).reduce((a, b) => a + b, 0);
  let acumulado = 0;
  const paretoModosFalla = Array.from(modoMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([modo, cantidad]) => {
      const pct = totalModos > 0 ? Number(((cantidad / totalModos) * 100).toFixed(1)) : 0;
      acumulado = Math.min(100, Number((acumulado + pct).toFixed(1)));
      return { modo, cantidad, pct, pctAcumulado: acumulado };
    });

  return { topEquipos, paretoModosFalla };
}

export function calcularMtbfPorFamilia(hallazgos = [], activos = {}, diasVentana = 365) {
  const famEquipos = new Map();
  const famEventos = new Map();

  for (const [mhRaw, act] of Object.entries(activos || {})) {
    if (!/^MH\d{3,6}[A-Z]?$/i.test(mhRaw) || !act) continue;
    const fam = clasificarFamiliaEquipo(act.descripcion || act.tipo || '', act.nombre || '', act.area || '');
    if (!famEquipos.has(fam)) famEquipos.set(fam, new Set());
    famEquipos.get(fam).add(mhRaw.toUpperCase());
  }

  const list = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || []))
    .filter((h) => h && typeof h === 'object' && /^MH\d{3,6}[A-Z]?$/i.test(String(h.equipo || '').trim()));

  for (const h of list) {
    const mh = String(h.equipo).trim().toUpperCase();
    const act = activos[mh] || {};
    const fam = clasificarFamiliaEquipo(act.descripcion || act.tipo || '', h.componente || '', h.area || act.area || '');
    if (!famEquipos.has(fam)) famEquipos.set(fam, new Set());
    famEquipos.get(fam).add(mh);
    famEventos.set(fam, (famEventos.get(fam) || 0) + 1);
  }

  const dias = Math.max(30, Number(diasVentana) || 365);
  return Array.from(famEquipos.entries())
    .map(([familia, setEq]) => {
      const equipos = setEq.size;
      const eventos = famEventos.get(familia) || 0;
      const mtbfDias = Math.round((equipos * dias) / Math.max(1, eventos));
      return { familia, equipos, eventos, mtbfDias };
    })
    .sort((a, b) => b.eventos - a.eventos || a.mtbfDias - b.mtbfDias);
}

export function calcularRoiFallasEvitadas(hallazgos = [], tarifas = TARIFAS_HORA_DEFECTO) {
  const list = (Array.isArray(hallazgos) ? hallazgos : Object.values(hallazgos || []))
    .filter((h) => h && typeof h === 'object' && /^MH\d{3,6}[A-Z]?$/i.test(String(h.equipo || '').trim()));

  const tar = { ...TARIFAS_HORA_DEFECTO, ...(tarifas || {}) };
  const totalHallazgos = list.length;
  const cerrados = list.filter(esCerrado);
  const tasaCierrePct = totalHallazgos > 0 ? Number(((cerrados.length / totalHallazgos) * 100).toFixed(1)) : 0;

  const casos = [];
  let totalHoras = 0;
  let totalUsd = 0;
  const leadTimes = [];

  for (const h of cerrados) {
    const sev = String(h.severidad || '').toUpperCase();
    const esEvitada = h.fallaEvitada === true
      || (h.fallaEvitada !== false && h.resultadoIntervencion !== 'falsa_alarma' && /CRITIC|ALTA|A1|A2/.test(sev));
    if (!esEvitada) continue;

    const area = String(h.area || 'PLANTA').toUpperCase();
    const horasExp = Number(h.horasEvitadas);
    const horasEvitadas = Number.isFinite(horasExp) && horasExp > 0 ? horasExp : horasDefectoPorSeveridad(sev);
    const tarifaHora = Number.isFinite(Number(tar[area])) && Number(tar[area]) > 0
      ? Number(tar[area])
      : (Number(tar.default) || TARIFAS_HORA_DEFECTO.default);
    const ahorroUsd = Math.round(horasEvitadas * tarifaHora);
    const leadTimeDias = diasEntre(h.fechaDeteccion, h.fechaResuelto);
    if (leadTimeDias !== null) leadTimes.push(leadTimeDias);

    totalHoras += horasEvitadas;
    totalUsd += ahorroUsd;

    casos.push({
      id: h.id || '',
      mh: String(h.equipo).trim().toUpperCase(),
      area,
      modoFalla: inferirModoFallaIso14224(h),
      avisoSap: h.aviso || '',
      severidad: sev || 'ALTA',
      fechaDeteccion: h.fechaDeteccion || '',
      fechaResuelto: h.fechaResuelto || '',
      leadTimeDias,
      asFound: h.valorAntes || '',
      asLeft: h.valorDespues || '',
      horasEvitadas,
      tarifaHora,
      ahorroUsd
    });
  }

  casos.sort((a, b) => b.ahorroUsd - a.ahorroUsd || b.horasEvitadas - a.horasEvitadas);
  const leadTimePromedioDias = leadTimes.length
    ? Number((leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length).toFixed(1))
    : 0;

  return {
    totalCasos: casos.length,
    totalHoras,
    totalUsd,
    leadTimePromedioDias,
    tasaCierrePct,
    casos
  };
}

export function calcularSaludTribologica(aceiteRaw = {}, activos = {}) {
  const porArea = new Map();

  for (const [mhRaw, comps] of Object.entries(aceiteRaw || {})) {
    const mh = String(mhRaw || '').trim().toUpperCase();
    if (!/^MH\d{3,6}[A-Z]?$/i.test(mh) || !comps || typeof comps !== 'object') continue;
    const area = String((activos[mh] && activos[mh].area) || 'PLANTA').toUpperCase();
    if (!porArea.has(area)) {
      porArea.set(area, { area, criticos: 0, alertas: 0, normales: 0, muestras: 0, alertasClave: new Set() });
    }
    const bucket = porArea.get(area);

    for (const comp of Object.values(comps)) {
      if (!comp || typeof comp !== 'object') continue;
      const samples = Array.isArray(comp.samples) ? comp.samples : Object.values(comp.samples || {});
      if (!samples.length) continue;
      const last = samples[samples.length - 1] || {};
      bucket.muestras += 1;

      const estado = String(last.estado || last.condicion || last.severidad || '').toUpperCase();
      const fe = Number(last.Fe ?? last.fe ?? last.fePpm);
      const si = Number(last.Si ?? last.si ?? last.siPpm);
      const h2o = Number(last.agua ?? last.aguaPct ?? last.H2O);

      let sev = 'NORMAL';
      if (/CRITIC/.test(estado) || (Number.isFinite(fe) && fe >= 100) || (Number.isFinite(si) && si >= 50) || (Number.isFinite(h2o) && h2o >= 0.5)) {
        sev = 'CRITICO';
      } else if (/ALERT|PRECAUC|ALT/.test(estado) || (Number.isFinite(fe) && fe >= 50) || (Number.isFinite(si) && si >= 25) || (Number.isFinite(h2o) && h2o >= 0.1)) {
        sev = 'ALERTA';
      }

      if (sev === 'CRITICO') bucket.criticos += 1;
      else if (sev === 'ALERTA') bucket.alertas += 1;
      else bucket.normales += 1;

      if (Number.isFinite(fe) && fe >= 50) bucket.alertasClave.add('Desgaste Fe');
      if (Number.isFinite(si) && si >= 25) bucket.alertasClave.add('Contaminación Si/Polvo');
      if (Number.isFinite(h2o) && h2o >= 0.1) bucket.alertasClave.add('Agua en aceite');
      if (last.iso4406) bucket.alertasClave.add(`ISO ${last.iso4406}`);
    }
  }

  return Array.from(porArea.values())
    .map((b) => ({
      area: b.area,
      muestras: b.muestras,
      criticos: b.criticos,
      alertas: b.alertas,
      normales: b.normales,
      principalesAlertas: Array.from(b.alertasClave).slice(0, 3)
    }))
    .sort((a, b) => b.criticos - a.criticos || b.alertas - a.alertas || a.area.localeCompare(b.area));
}
