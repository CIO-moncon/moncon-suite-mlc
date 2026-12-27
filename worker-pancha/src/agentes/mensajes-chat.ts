// ============================================================================
// mensajes-chat.js — Conversación con herramientas para /api/pancha/analizar
// ----------------------------------------------------------------------------
// El chat de PanchItA ejecuta las herramientas en el navegador y manda la
// conversación completa (system, user, assistant con tool_calls, tool). Aquí
// se valida y recorta antes de pasarla al modelo, y se traduce al formato
// Responses (`input`) que usan los gpt-oss de Workers AI.
// ============================================================================

export const MAX_MENSAJES_CHAT = 40;
export const MAX_CARACTERES_MENSAJE = 12000;
export const MAX_CARACTERES_CONVERSACION = 60000;
import type { EntradaResponses, HerramientaOpenAI, HerramientaResponses, LlamadaHerramienta, MensajeChat } from '../tipos.ts';

const ROLES = new Set<unknown>(['system', 'user', 'assistant', 'tool']);

/** Mensaje tal como llega del navegador, antes de validarlo. */
interface MensajeCrudo {
  role?: unknown;
  content?: unknown;
  tool_call_id?: unknown;
  tool_calls?: unknown;
}

interface LlamadaCruda {
  id?: unknown;
  function?: { name?: unknown; arguments?: unknown };
}

function texto(v: unknown, max = MAX_CARACTERES_MENSAJE): string {
  return String(v == null ? '' : v).slice(0, max);
}

/** Devuelve la conversación saneada o null si no es válida. */
export function validarMensajesChat(raw: unknown): MensajeChat[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out: MensajeChat[] = [];
  for (const m of raw.slice(-MAX_MENSAJES_CHAT) as MensajeCrudo[]) {
    if (!m || typeof m !== 'object' || !ROLES.has(m.role)) continue;
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      out.push({
        role: 'assistant',
        content: texto(m.content),
        tool_calls: (m.tool_calls.slice(0, 6) as Array<LlamadaCruda | null>).map((c, i): LlamadaHerramienta => ({
          id: texto((c && c.id) || `call_${i + 1}`, 80),
          type: 'function',
          function: { name: texto(c && c.function && c.function.name, 64), arguments: texto((c && c.function && c.function.arguments) || '{}', 2000) }
        })).filter((c) => c.function.name)
      });
      continue;
    }
    if (m.role === 'tool') {
      out.push({ role: 'tool', tool_call_id: texto(m.tool_call_id, 80), content: texto(m.content) });
      continue;
    }
    const c = texto(m.content);
    if (c.trim()) out.push({ role: m.role as 'system' | 'user' | 'assistant', content: c });
  }
  // Tope total: se recortan primero los resultados de herramientas más antiguos.
  let total = out.reduce((s, m) => s + (m.content || '').length, 0);
  for (let i = 0; i < out.length && total > MAX_CARACTERES_CONVERSACION; i += 1) {
    if (out[i].role === 'tool' && out[i].content.length > 600) {
      total -= out[i].content.length - 600;
      out[i] = { ...out[i], content: `${out[i].content.slice(0, 600)}…(recortado)` };
    }
  }
  if (!out.some((m) => m.role === 'user')) return null;
  return out;
}

/** Herramientas en formato Responses (planas) para gpt-oss en Workers AI. */
export function aToolsResponses(tools: Array<HerramientaOpenAI | HerramientaResponses> = []): Array<HerramientaOpenAI | HerramientaResponses> {
  return (Array.isArray(tools) ? tools : []).map((t): HerramientaOpenAI | HerramientaResponses => (t && (t as HerramientaOpenAI).function
    ? { type: 'function', name: (t as HerramientaOpenAI).function.name, description: (t as HerramientaOpenAI).function.description || '', parameters: (t as HerramientaOpenAI).function.parameters || { type: 'object', properties: {} } }
    : t)).filter(Boolean);
}

/** Conversación en formato Responses `input` (function_call / function_call_output). */
export function aEntradaResponses(messages: MensajeChat[] = []): EntradaResponses[] {
  const input: EntradaResponses[] = [];
  for (const m of messages) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      if (m.content) input.push({ role: 'assistant', content: m.content });
      m.tool_calls.forEach((c) => input.push({ type: 'function_call', call_id: c.id, name: c.function.name, arguments: c.function.arguments || '{}' }));
    } else if (m.role === 'tool') {
      input.push({ type: 'function_call_output', call_id: m.tool_call_id, output: m.content });
    } else {
      input.push({ role: m.role, content: m.content });
    }
  }
  return input;
}
