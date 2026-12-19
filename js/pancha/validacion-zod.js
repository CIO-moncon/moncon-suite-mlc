// ============================================================================
// js/pancha/validacion-zod.js — Fase 2: Validación Zod + Búsqueda MiniSearch
// ============================================================================
import { z } from 'zod';
import MiniSearch from 'minisearch';

export const EvidenciaSchema = z.object({
  dato: z.string().min(1),
  valor: z.union([z.string(), z.number()]),
  fecha: z.string().optional().default(''),
  fuente: z.string().min(1)
});

export const RespuestaPanchaSchema = z.object({
  diagnostico: z.string().min(1),
  severidad_calculada: z.enum(['NORMAL', 'MEDIO', 'ALTO', 'CRITICO', 'S/D']),
  evidencia: z.array(EvidenciaSchema),
  modo_falla_probable: z.string().optional().default(''),
  recomendacion: z.string().min(1),
  plazo: z.string().optional().default(''),
  confianza: z.enum(['alta', 'media_alta', 'media', 'baja']),
  datos_faltantes: z.array(z.string()).optional().default([])
});

export function validarRespuestaPancha(payload) {
  return RespuestaPanchaSchema.safeParse(payload);
}

export function crearBuscadorBiblioteca(documentos = []) {
  const ms = new MiniSearch({
    fields: ['titulo', 'seccion', 'contenido', 'tags'],
    storeFields: ['id', 'titulo', 'seccion', 'contenido'],
    searchOptions: { prefix: true, fuzzy: 0.2, boost: { titulo: 2, seccion: 1.5 } }
  });
  const limpios = (Array.isArray(documentos) ? documentos : []).map((d, i) => ({
    id: d.id ?? String(i),
    titulo: String(d.titulo || ''),
    seccion: String(d.seccion || ''),
    contenido: String(d.contenido || ''),
    tags: Array.isArray(d.tags) ? d.tags.join(' ') : String(d.tags || '')
  }));
  ms.addAll(limpios);
  return {
    buscar(query, limite = 8) {
      return ms.search(String(query || '')).slice(0, limite);
    }
  };
}
