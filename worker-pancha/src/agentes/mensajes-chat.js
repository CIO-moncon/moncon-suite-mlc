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
const ROLES = new Set(['system', 'user', 'assistant', 'tool']);

function texto(v, max = MAX_CARACTERES_MENSAJE) {
  return String(v == null ? '' : v).slice(0, max);
}

/** Devuelve la conversación saneada o null si no es válida. */
export function validarMensajesChat(raw) {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out = [];
  for (const m of raw.slice(-MAX_MENSAJES_CHAT)) {
    if (!m || typeof m !== 'object' || !ROLES.has(m.role)) continue;
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      out.push({
        role: 'assistant',
        content: texto(m.content),
        tool_calls: m.tool_calls.slice(0, 6).map((c, i) => ({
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
    if (c.trim()) out.push({ role: m.role, content: c });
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
export function aToolsResponses(tools = []) {
  return (Array.isArray(tools) ? tools : []).map((t) => (t && t.function
    ? { type: 'function', name: t.function.name, description: t.function.description || '', parameters: t.function.parameters || { type: 'object', properties: {} } }
    : t)).filter(Boolean);
}

/** Conversación en formato Responses `input` (function_call / function_call_output). */
export function aEntradaResponses(messages = []) {
  const input = [];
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
