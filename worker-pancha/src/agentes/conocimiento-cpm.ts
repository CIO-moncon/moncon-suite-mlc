// ============================================================================
// conocimiento-cpm.js — Índice léxico de Biblioteca Técnica y Criterios CPM
// ----------------------------------------------------------------------------
// Sin dependencias externas (MIT). Indexa normas ISO/ASTM/NETA, FMEA ISO 14224
// y criterios internos de Mina Los Colorados para citar sección exacta.
// ============================================================================

/** Documento del corpus técnico indexado. */
export interface DocumentoCpm {
  id: string;
  fuente: string;
  seccion: string;
  texto: string;
}

export interface HitConocimiento extends DocumentoCpm {
  score: number;
}

export const CORPUS_CPM: DocumentoCpm[] = [
  {
    id: 'cpm-iso-20816-3',
    fuente: 'Biblioteca Técnica · Vibraciones',
    seccion: 'ISO 20816-3 / Grupos 1 y 2',
    texto: 'Grupo 2 base rígida: Zona A <= 1.4 mm/s, Zona B 1.4–2.8 mm/s (Normal), Zona C 2.8–4.5 mm/s (Alerta/Alarma), Zona D > 4.5 mm/s (Crítico). Grupo 1 base rígida: AB 2.3, BC 4.5, CD 7.1 mm/s.'
  },
  {
    id: 'cpm-iso-4406',
    fuente: 'Biblioteca Técnica · Tribología',
    seccion: 'ISO 4406 / ASTM D7720',
    texto: 'Código de limpieza ISO 4406 (4/6/14 micras). Alerta desde 20/17/14, Crítico desde 22/19/16. ASTM D7720: Fe >= 50 ppm Alerta, Fe >= 100 ppm Crítico; Si >= 25 ppm Alerta; Agua >= 0.1% Alerta, >= 0.5% Crítico.'
  },
  {
    id: 'cpm-neta-termografia',
    fuente: 'Biblioteca Técnica · Termografía',
    seccion: 'ISO 18434-1 / NETA MTS',
    texto: 'Criterio ΔT sobre referencia/similar: < 4 °C Normal, 4–15 °C Alerta (posible deficiencia), 15–40 °C Crítico (deficiencia mayor), >= 40 °C Emergencia inmediata. Emisividad estándar 0.95 en equipos pintados/oxidados.'
  },
  {
    id: 'cpm-ciclos-28d',
    fuente: 'Criterio Interno CPM MLC',
    seccion: 'Control de Ciclos 28 días',
    texto: 'Ciclo estándar de inspección en planta es 28 días (o cycleDays configurado por hallazgo activo: 7, 14 o 21 días). Equipos en standby/detención prolongada se marcan standby=true y no cuentan como atraso.'
  },
  {
    id: 'cpm-espectros-fmea',
    fuente: 'Biblioteca Técnica · FMEA ISO 14224',
    seccion: 'Frecuencias Cinemáticas y Modos de Falla',
    texto: '1X radial indica desbalanceo (FME-UNB); 2X axial/radial indica desalineamiento o soltura estructural (FME-MIS / FME-LOO); GMF indica desgaste de dientes de engranaje (FME-GMF); BPFO/BPFI/BSF/FTF indican fatiga en rodamientos (FME-BRG).'
  },
  {
    id: 'cpm-isa-18-2',
    fuente: 'Norma ANSI/ISA-18.2',
    seccion: 'Gestión de Alarmas Anti-Avalancha',
    texto: 'Las alarmas se agrupan por equipo MH para evitar avalanchas. Solo alarmas no reconocidas pulsan; reconocimiento y supresión temporal quedan auditados con motivo y plazo.'
  }
];

function tokenizar(txt: unknown): string[] {
  return String(txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

export function buscarConocimientoCpm(consulta: unknown, topK = 3, corpus: DocumentoCpm[] = CORPUS_CPM): HitConocimiento[] {
  const qTokens = tokenizar(consulta);
  if (qTokens.length === 0) return [];
  const scored = corpus.map((doc) => {
    const docText = `${doc.seccion} ${doc.fuente} ${doc.texto}`;
    const dTokens = new Set(tokenizar(docText));
    let hits = 0;
    for (const qt of qTokens) {
      if (dTokens.has(qt)) hits += 1;
    }
    const score = hits / qTokens.length;
    return { ...doc, score: Number(score.toFixed(3)) };
  }).filter((d) => d.score > 0);

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}
