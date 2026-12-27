// ============================================================================
// worker-pancha/src/agente.js — Etapa B: Ciclo /agente de Pancha Autónoma
// ----------------------------------------------------------------------------
// - Cascada de modelos open-weight para tool calling (sin OpenRouter 429):
//     1) Groq openai/gpt-oss-120b
//     2) Workers AI @cf/openai/gpt-oss-120b · 3) Groq qwen/qwen3.8-27b
//     4) Workers AI @cf/zai-org/glm-4.7-flash (el chat del sitio usa /analizar)
// - Máximo 6 pasos, 25 s de presupuesto y 1 reintento por ruta.
// - Las herramientas se ejecutan en el navegador (cero credenciales Firebase aquí).
// ============================================================================

import type { HerramientaOpenAI, LlamadaHerramienta, MensajeChat, MensajeRespuestaOpenAI, Proveedor, RespuestaChatCompletions } from './tipos.ts';

/** Ruta de la cascada del ciclo /agente (sin endpoint: lo resuelve `llamarModelo`). */
export interface RutaAgente {
  id: string;
  proveedor: Proveedor;
  modelo: string;
}

/** Payload que recibe `llamarModelo` (formato chat completions). */
export interface PayloadAgente {
  messages: MensajeChat[];
  tools: HerramientaOpenAI[];
  tool_choice: 'auto';
  temperature: number;
}

/** Respuesta del modelo: chat completions completo o solo el mensaje. */
export type RespuestaModeloAgente = (RespuestaChatCompletions & { message?: MensajeRespuestaOpenAI }) | null | undefined;

export type TurnoAgente =
  | { ok: true; type: 'final'; paso: number; modelo: string; text: string }
  | { ok: true; type: 'tool_call'; paso: number; modelo: string; calls: LlamadaHerramienta[] }
  | { ok: false; type: 'error'; paso: number; errores: string[]; text: string };

export interface OpcionesTurnoAgente {
  messages?: MensajeChat[];
  tools?: HerramientaOpenAI[];
  paso?: number | string;
  llamarModelo: (ruta: RutaAgente, payload: PayloadAgente) => Promise<RespuestaModeloAgente>;
}

export const MAX_PASOS_AGENTE = 6;
export const MAX_MS_AGENTE = 25000;

export const CASCADA_AGENTE: RutaAgente[] = [
  { id: 'groq_gpt_oss_120b', proveedor: 'groq', modelo: 'openai/gpt-oss-120b' },
  { id: 'cf_workers_ai_gpt_oss_120b', proveedor: 'workers_ai', modelo: '@cf/openai/gpt-oss-120b' },
  { id: 'groq_qwen38_27b', proveedor: 'groq', modelo: 'qwen/qwen3.8-27b' },
  { id: 'cf_workers_ai_glm47_flash', proveedor: 'workers_ai', modelo: '@cf/zai-org/glm-4.7-flash' }
];

export const SYSTEM_PROMPT_AGENTE = [
  'Eres Pancha, agente de confiabilidad de MONCON (Mina Los Colorados).',
  'Nunca inventes cifras, fechas ni estados: consulta las herramientas disponibles.',
  'Las severidades (ISO 20816, ISO 4406, ASTM D7720, NETA ΔT) ya vienen calculadas por código.',
  'Cita siempre el dato, la fecha y la fuente en español de Chile.'
].join(' ');

/**
 * Ejecuta un turno del ciclo /agente (plan -> herramienta -> observación -> respuesta).
 * `llamarModelo(ruta, payload)` es inyectable para pruebas unitarias.
 */
export async function ejecutarTurnoAgente({
  messages = [],
  tools = [],
  paso = 1,
  llamarModelo
}: OpcionesTurnoAgente = {} as OpcionesTurnoAgente): Promise<TurnoAgente> {
  const pasoActual = Number(paso) || 1;
  if (pasoActual > MAX_PASOS_AGENTE) {
    return {
      ok: true,
      type: 'final',
      paso: pasoActual,
      modelo: 'limite_pasos',
      text: 'Alcancé el límite de 6 pasos de consulta. Resume o acota el equipo MH para continuar.'
    };
  }

  const msgs: MensajeChat[] = [
    { role: 'system', content: SYSTEM_PROMPT_AGENTE },
    ...(Array.isArray(messages) ? messages : [])
  ];

  const inicio = Date.now();
  const errores: string[] = [];

  for (const ruta of CASCADA_AGENTE) {
    if (Date.now() - inicio > MAX_MS_AGENTE) break;
    for (let intento = 0; intento < 2; intento++) {
      try {
        const res = await llamarModelo(ruta, {
          messages: msgs,
          tools,
          tool_choice: 'auto',
          temperature: 0.1
        });
        const msg: MensajeRespuestaOpenAI = res?.choices?.[0]?.message || res?.message || {};
        if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
          return {
            ok: true,
            type: 'tool_call',
            paso: pasoActual,
            modelo: ruta.id,
            calls: msg.tool_calls
          };
        }
        if (msg.content) {
          return {
            ok: true,
            type: 'final',
            paso: pasoActual,
            modelo: ruta.id,
            text: String(msg.content).trim()
          };
        }
        break;
      } catch (err) {
        errores.push(`${ruta.id}#${intento + 1}: ${(err as Error)?.message || err}`);
      }
    }
  }

  return {
    ok: false,
    type: 'error',
    paso: pasoActual,
    errores,
    text: 'No pude completar la consulta con las rutas de Pancha disponibles.'
  };
}
