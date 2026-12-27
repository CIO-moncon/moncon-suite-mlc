// ============================================================================
// historial-chat.js — Memoria corta de la conversación del chat de PanchItA
// ----------------------------------------------------------------------------
// - El navegador envía `historial` opcional (últimos turnos user/assistant).
// - Aquí se valida y recorta: solo roles user/assistant, máx. 6 turnos,
//   600 caracteres por turno y 3.000 en total (para no gastar tokens).
// - Nada se guarda en RTDB: el historial vive en la sesión del navegador.
// ============================================================================

import type { MensajeChat, TurnoHistorial } from '../tipos.ts';

export const HISTORIAL_MAX_TURNOS = 6;
export const HISTORIAL_MAX_CARACTERES_TURNO = 600;
export const HISTORIAL_MAX_CARACTERES_TOTAL = 3000;

const ROLES_PERMITIDOS = new Set(['user', 'assistant']);
const MH_FIND_REGEX = /\b(MH\d{3,6}[A-Z]?)\b/i;

/**
 * Valida y recorta el historial recibido. Descarta todo lo que no sea
 * { role: 'user'|'assistant', content: string no vacío } y deja solo los
 * últimos turnos dentro de los topes. Siempre devuelve un arreglo nuevo.
 */
export function validarHistorial(raw: unknown, {
  maxTurnos = HISTORIAL_MAX_TURNOS,
  maxCaracteresTurno = HISTORIAL_MAX_CARACTERES_TURNO,
  maxCaracteresTotal = HISTORIAL_MAX_CARACTERES_TOTAL
} = {}): TurnoHistorial[] {
  if (!Array.isArray(raw)) return [];
  const limpios: TurnoHistorial[] = [];
  // Se revisan como máximo los últimos 50 elementos para no procesar cargas enormes
  (raw.slice(-50) as Array<{ role?: unknown; content?: unknown } | null>).forEach((t) => {
    if (!t || typeof t !== 'object') return;
    const role = typeof t.role === 'string' ? t.role.trim().toLowerCase() : '';
    if (!ROLES_PERMITIDOS.has(role)) return;
    if (typeof t.content !== 'string') return;
    const content = t.content.trim().slice(0, maxCaracteresTurno);
    if (!content) return;
    limpios.push({ role: role as TurnoHistorial['role'], content });
  });
  const ultimos = limpios.slice(-maxTurnos);
  // Tope total: se conservan los turnos más recientes
  const salida: TurnoHistorial[] = [];
  let total = 0;
  for (let i = ultimos.length - 1; i >= 0; i -= 1) {
    const largo = ultimos[i].content.length;
    if (total + largo > maxCaracteresTotal) break;
    total += largo;
    salida.unshift(ultimos[i]);
  }
  return salida;
}

/** Mensajes para el modelo: historial previo y, al final, la pregunta actual. */
export function construirMensajesConversacion(historial: TurnoHistorial[] | unknown, prompt: unknown): MensajeChat[] {
  const previos: MensajeChat[] = Array.isArray(historial) ? (historial as TurnoHistorial[]).map((t) => ({ role: t.role, content: t.content })) : [];
  return [...previos, { role: 'user', content: String(prompt || '') }];
}

/** Último código MH mencionado por el usuario en el historial (o ''). */
export function mhDesdeHistorial(historial: TurnoHistorial[] | unknown): string {
  const lista: Array<TurnoHistorial | null> = Array.isArray(historial) ? historial : [];
  for (let i = lista.length - 1; i >= 0; i -= 1) {
    const t = lista[i];
    if (!t || t.role !== 'user') continue;
    const m = String(t.content || '').toUpperCase().match(MH_FIND_REGEX);
    if (m) return m[1];
  }
  return '';
}

/** Texto del último turno del usuario en el historial (o ''). */
export function ultimaPreguntaUsuario(historial: TurnoHistorial[] | unknown): string {
  const lista: Array<TurnoHistorial | null> = Array.isArray(historial) ? historial : [];
  for (let i = lista.length - 1; i >= 0; i -= 1) {
    if (lista[i] && lista[i]!.role === 'user') return String(lista[i]!.content || '');
  }
  return '';
}
