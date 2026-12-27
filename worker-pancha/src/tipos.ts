// ============================================================================
// tipos.ts — Contratos del Worker de PanchItA (solo tipos, se borran al compilar)
// ----------------------------------------------------------------------------
// - Env: variables, secretos y bindings declarados en wrangler.toml.
// - Mensajes del chat con roles de herramientas (system/user/assistant/tool).
// - Respuestas de cada proveedor: Groq y OpenRouter (chat completions estilo
//   OpenAI) y Workers AI (formato Responses de gpt-oss o chat de GLM).
// - Cuerpos y respuestas de /api/pancha/analizar y /api/pancha/agente.
// - Nodos RTDB que el Worker lee o escribe (incluida la cron).
// Este archivo no tiene código ejecutable: no cambia el comportamiento.
// ============================================================================

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** Valor JSON tal como llega de RTDB o de un cuerpo HTTP (forma desconocida). */
export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/**
 * Registro RTDB con forma abierta: los módulos de la suite agregan campos
 * con el tiempo, así que se declaran los conocidos y se admite el resto.
 */
export type RegistroLibre = Record<string, any>;

/** Marca de servidor de RTDB: la base escribe la hora al guardar. */
export interface MarcaTiempoServidor {
  '.sv': 'timestamp';
}

/** Error que lleva el estado HTTP o un código propio (proveedores, RTDB). */
export interface ErrorConEstado extends Error {
  httpStatus?: number;
  detail?: string;
  code?: string;
}

// ---------------------------------------------------------------------------
// Entorno del Worker (wrangler.toml + secretos)
// ---------------------------------------------------------------------------

export interface Env {
  // [vars]
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DB_URL?: string;
  ALLOWED_ORIGIN?: string;
  ALLOW_LOCAL_ORIGINS?: string;
  RATE_LIMIT_PER_MINUTE?: string | number;
  RATE_LIMIT_PER_DAY?: string | number;
  COOLDOWN_429_MS?: string | number;
  MODELS_CACHE_TTL_MS?: string | number;
  ROUTE_TIMEOUT_MS?: string | number;
  DEV_MODE?: string | boolean;
  ALLOW_EMULATOR_TOKENS?: string | boolean;
  NTFY_TOPIC?: string;
  NTFY_BASE_URL?: string;
  /** Cascada alternativa en JSON (arreglo de RutaModelo). */
  CASCADE_JSON?: string;
  // Secretos (wrangler secret put; nunca en el repo)
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  EMULATOR_AUTH_SECRET?: string;
  // Bindings
  AI?: BindingWorkersAI;
  RATE_LIMITER?: DurableObjectNamespace;
  PANCHA_AGENT?: DurableObjectNamespace;
}

/** Subconjunto del binding `AI` que usa el Worker. */
export interface BindingWorkersAI {
  run(modelo: string, payload: PayloadWorkersAI): Promise<RespuestaWorkersAI>;
}

// ---------------------------------------------------------------------------
// Autenticación y límites
// ---------------------------------------------------------------------------

export type RolSuite = 'administrador' | 'analista' | 'usuario';

export interface AuthOk {
  ok: true;
  uid: string;
  email: string;
  role: string;
}

export interface AuthFallo {
  ok: false;
  status: number;
  error: string;
}

export type AuthInfo = AuthOk | AuthFallo;

export interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

export interface JwtPayloadFirebase {
  sub?: unknown;
  aud?: unknown;
  iss?: unknown;
  exp?: number;
  iat?: number;
  email?: string;
}

export interface ResultadoRateLimit {
  allowed: boolean;
  retryAfter: number;
  remainingDay: number;
}

// ---------------------------------------------------------------------------
// Mensajes del chat con herramientas (formato chat completions de OpenAI)
// ---------------------------------------------------------------------------

export interface LlamadaHerramienta {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface MensajeSistema {
  role: 'system';
  content: string;
}

export interface MensajeUsuario {
  role: 'user';
  content: string;
}

export interface MensajeAsistente {
  role: 'assistant';
  content: string;
  tool_calls?: LlamadaHerramienta[];
}

export interface MensajeHerramienta {
  role: 'tool';
  tool_call_id: string;
  content: string;
}

export type MensajeChat = MensajeSistema | MensajeUsuario | MensajeAsistente | MensajeHerramienta;
export type RolMensaje = MensajeChat['role'];

/** Contenido multimodal (texto + imagen) para modelos con visión. */
export type ParteContenido =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

/** Mensaje tal como se envía a Groq/OpenRouter (admite contenido multimodal). */
export type MensajeProveedor = MensajeChat | { role: 'user'; content: string | ParteContenido[] };

/** Turno del historial corto (solo user/assistant). */
export interface TurnoHistorial {
  role: 'user' | 'assistant';
  content: string;
}

/** Definición de herramienta en formato OpenAI (chat completions). */
export interface HerramientaOpenAI {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

/** Definición de herramienta en formato Responses (plana) para gpt-oss. */
export interface HerramientaResponses {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** Elemento del `input` en formato Responses. */
export type EntradaResponses =
  | { role: RolMensaje; content: string }
  | { type: 'function_call'; call_id: string; name: string; arguments: string }
  | { type: 'function_call_output'; call_id: string; output: string };

export type ToolChoice = 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };

// ---------------------------------------------------------------------------
// Cascada de modelos y proveedores
// ---------------------------------------------------------------------------

export type Proveedor = 'groq' | 'workers_ai' | 'openrouter';

export interface RutaModelo {
  id: string;
  proveedor: Proveedor;
  modelo: string;
  endpoint?: string;
  soportaVision?: boolean;
  soportaJsonObject?: boolean;
  soportaReasoningEffort?: boolean;
  soportaTools?: boolean;
  /** Solo Workers AI: 'responses' (gpt-oss) o 'chat' (GLM). Sin valor = responses. */
  formato?: 'responses' | 'chat';
  prioridad?: number;
  habilitado?: boolean;
}

/** Lo que /analizar y /diagnostico entregan a una ruta. */
export interface PayloadRuta {
  especialista: string;
  prompt: string;
  systemPrompt?: string;
  imagen?: string;
  temperatura?: unknown;
  maxTokens?: number;
  tools?: HerramientaOpenAI[];
  tool_choice?: ToolChoice;
  messages?: MensajeChat[] | null;
  expectJson?: boolean;
  // /stream (ver pendiente: runCascade no existe)
  equipo?: string;
  mediciones?: RegistroLibre;
  hechosFijos?: unknown;
}

/** Resultado normalizado de cualquier proveedor. */
export type ResultadoRuta =
  | { mode: 'tool_calls'; toolCalls: LlamadaHerramienta[]; content: string }
  | { mode: 'text'; content: string };

// --- Groq y OpenRouter (chat completions estilo OpenAI) ---

export interface CuerpoChatCompletions {
  model: string;
  messages: MensajeProveedor[];
  temperature: number;
  max_tokens: number;
  tools?: HerramientaOpenAI[];
  tool_choice?: ToolChoice;
  response_format?: { type: 'json_object' };
  /** Groq */
  reasoning_effort?: 'low' | 'medium' | 'high';
  /** OpenRouter */
  reasoning?: { effort: 'low' | 'medium' | 'high' };
}

export interface MensajeRespuestaOpenAI {
  role?: string;
  content?: string | Array<{ type?: string; text?: string; content?: string } | null> | null;
  tool_calls?: LlamadaHerramienta[];
  /** Groq gpt-oss/qwen: razonamiento aparte del contenido. */
  reasoning?: string;
  /** OpenRouter / algunos proveedores. */
  reasoning_content?: string;
}

export interface RespuestaChatCompletions {
  id?: string;
  model?: string;
  choices?: Array<{ index?: number; message?: MensajeRespuestaOpenAI; finish_reason?: string }>;
  error?: { code?: number | string; message?: string };
}

/** GET /models de Groq y OpenRouter. */
export interface RespuestaListaModelos {
  data?: Array<{ id?: string } | null>;
}

// --- Workers AI ---

export interface PayloadWorkersAIChat {
  messages: MensajeChat[];
  max_tokens: number;
  temperature: number;
  tools?: HerramientaOpenAI[];
  tool_choice?: ToolChoice;
}

export interface PayloadWorkersAIResponses {
  input: EntradaResponses[];
  reasoning: { effort: 'low' | 'medium' | 'high' };
  tools?: HerramientaResponses[];
}

export type PayloadWorkersAI = PayloadWorkersAIChat | PayloadWorkersAIResponses;

/** Llamada a herramienta tal como la devuelve Workers AI (plana u OpenAI). */
export interface LlamadaHerramientaWorkersAI {
  id?: string;
  type?: string;
  name?: string;
  arguments?: string | Record<string, unknown>;
  function?: { name: string; arguments: string };
}

export interface ElementoSalidaResponses {
  type?: string;
  id?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  text?: string;
  content?: Array<{ type?: string; text?: string; output_text?: string } | null>;
}

export interface RespuestaWorkersAIObjeto {
  /** Modelos de texto clásicos. */
  response?: string;
  tool_calls?: LlamadaHerramientaWorkersAI[];
  /** Formato Responses (gpt-oss). */
  output?: Array<ElementoSalidaResponses | null>;
  output_text?: string;
  /** Formato chat completions (GLM). */
  choices?: Array<{ message?: MensajeRespuestaOpenAI & { content?: string | null } }>;
}

export type RespuestaWorkersAI = string | RespuestaWorkersAIObjeto | null | undefined;

// ---------------------------------------------------------------------------
// POST /api/pancha/analizar
// ---------------------------------------------------------------------------

export interface CuerpoAnalizar {
  prompt?: string;
  especialista?: string;
  systemPrompt?: string;
  imagen?: string;
  temperatura?: number;
  maxTokens?: number;
  tools?: HerramientaOpenAI[];
  tool_choice?: ToolChoice;
  /** Conversación completa con herramientas (se valida con validarMensajesChat). */
  messages?: unknown;
  expectJson?: boolean;
  forceRefreshModels?: boolean;
}

export interface IntentoRuta {
  id: string;
  proveedor?: Proveedor;
  modelo: string;
  estado: string;
  latenciaMs: number;
}

export interface DatosRutaAdmin {
  routeId?: string;
  modelo?: string;
  latenciaMs?: number;
}

export type RespuestaAnalizar =
  | ({ ok: true; mode: 'tool_calls'; toolCalls: LlamadaHerramienta[]; content: string; routeId: string; modelo: string; latenciaMs: number })
  | ({ ok: true; mode: 'json'; data: unknown; rawText: string } & DatosRutaAdmin)
  | ({ ok: true; mode: 'text'; rawText: string } & DatosRutaAdmin)
  | { ok: false; errorCode: string; attempts?: IntentoRuta[] };

// ---------------------------------------------------------------------------
// POST /api/pancha/agente
// ---------------------------------------------------------------------------

export interface CuerpoAgente {
  prompt?: string;
  modulo?: string;
  mh?: string;
  semanaPms?: string;
  historial?: unknown;
}

export interface Cita {
  modulo: string;
  registro: string;
  norma?: string;
}

export interface BorradorSugerido {
  tipo: 'hallazgo';
  mh: string;
  criticidad: string;
  descripcion: string;
  norma: string;
}

export interface SalidaFlujoAgente {
  ok: true;
  especialista: string;
  nombreEspecialista: string;
  modeloTier: 'chico' | 'grande';
  modeloUsado: string;
  llamadasLlm: number;
  cacheStats: { entries: number };
  observaciones: string[];
  propuestasCreadas: unknown[];
  borradoresSugeridos: BorradorSugerido[];
  citas: Cita[];
  contextoConversacion?: { turnosPrevios: number; mhHeredado: string };
}

export interface RespuestaCifraDirecta {
  directo: true;
  respuesta: string;
  citas?: Cita[];
  datos: unknown;
}

export type RespuestaAgente =
  | ({ ok: true } & RespuestaCifraDirecta)
  | SalidaFlujoAgente
  | { ok: false; errorCode: string };

/** POST /api/pancha/feedback (voto del analista y resultado en terreno). */
export interface CuerpoFeedback {
  tipo?: string;
  voto?: string;
  mh?: string;
  correccion?: string;
  resultadoIntervencion?: string;
  faenaId?: string;
  accionId?: string;
  propuestaId?: string;
  modoFallaReal?: string;
}

/** POST /api/pancha/stream. */
export interface CuerpoStream {
  especialista?: string;
  equipo?: string;
  prompt?: string;
  imagen?: string;
  mediciones?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Acceso a RTDB
// ---------------------------------------------------------------------------

export interface OpcionesRango {
  orderBy?: string;
  startAt?: unknown;
  limitToLast?: number;
}

/** Adaptador de RTDB (servicio en producción, objeto en memoria en pruebas). */
export interface StoreRtdb {
  read(path: string): Promise<any>;
  write(path: string, valor: unknown): Promise<unknown>;
  queryByChild?(path: string, child: string, valor: unknown): Promise<any>;
  queryRange?(path: string, opciones?: OpcionesRango): Promise<any>;
  atomicUpdate?(cambios: Record<string, unknown>): Promise<unknown>;
}

/** Store de solo lectura de la cron (kpis_portal_v1). */
export interface StoreLectura {
  read(path: string): Promise<any>;
  queryRange(path: string, opciones?: OpcionesRango): Promise<any>;
}

// ---------------------------------------------------------------------------
// Nodos RTDB
// ---------------------------------------------------------------------------

/** configuracion_ia/pancha/autonomia (Kill Switch). Lo escribe /autonomia. */
export interface NodoConfigAutonomia {
  autonomiaActiva?: boolean;
  actualizadoEn?: number | MarcaTiempoServidor;
  actualizadoPor?: string;
  actualizadoPorUid?: string;
}

/** configuracion_ia/pancha/autonomiaConfig: nivel máximo por rol y herramienta. */
export type NodoMatrizAutonomia = Partial<Record<string, Record<string, number | string>>>;

/** Nivel máximo por herramienta para un rol. */
export type MatrizRol = Record<string, number | string>;

/** pancha_metricas_autonomia_v1/{tipo}. */
export interface NodoMetricaAutonomia {
  casos30d?: number;
  aprobados30d?: number;
  rechazosSeguidos?: number;
  nivelActual?: number;
  propuestaSubidaNivel?: boolean;
  tasaAprobacion?: number;
  precisionTerreno?: PrecisionTerreno;
  actualizadoPor?: string;
  actualizadoEn?: number | MarcaTiempoServidor;
}

export interface PrecisionTerreno {
  total: number;
  confirmadas: number;
  falsasAlarmas: number;
  otroModoFalla: number;
  tasaAciertoPct: number;
}

export type EstadoPropuesta = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'APLICADA' | 'DESHECHA';

export interface Evidencia {
  dato: string;
  valor: string;
  fuente: string;
}

/** pancha_propuestas/{id}. */
export interface NodoPropuesta {
  id: string;
  tipo: string;
  mh: string;
  estado: EstadoPropuesta | string;
  motivo?: string;
  norma?: string;
  nodoDestino?: string;
  claveDestino?: string;
  rutaDestino?: string;
  antes?: unknown;
  despues?: unknown;
  nivelAutonomia?: string;
  confianzaPct?: number;
  correlacion?: unknown;
  evidencia?: Evidencia[];
  creadoEn?: number;
  solicitadoPor?: string;
  modelo?: string;
  // Decisión humana
  aprobadoPor?: string;
  aprobadoPorUid?: string;
  aprobadoEn?: MarcaTiempoServidor;
  accionId?: string;
  rechazadoPor?: string;
  rechazadoPorUid?: string;
  rechazadoEn?: MarcaTiempoServidor;
  motivoRechazo?: string;
  deshechoPor?: string;
  deshechoPorUid?: string;
  deshechoEn?: MarcaTiempoServidor;
}

/** pancha_acciones/{accionId}. */
export interface NodoAccion {
  id: string;
  propuestaId: string;
  mh?: string;
  tipo?: string;
  rutaDestino: string;
  estadoAnterior?: unknown;
  aplicadaEnProduccion?: boolean;
  aprobadoPor: string;
  aprobadoPorUid?: string;
  timestamp: number | MarcaTiempoServidor;
  estado: 'APLICADA' | 'DESHECHA' | string;
  // aprobarYAplicarPropuesta (orquestador)
  solicitadoPor?: string;
  modelo?: string;
  razonamiento?: string;
  norma?: string;
  snapshotAnterior?: unknown;
}

/** alarmas_estado_v2/{id} (solo los campos que escribe el Worker). */
export interface ParcheAlarmaEstado {
  estado: 'SUPRIMIDA' | 'ACTIVA_REC';
  motivoSupresion?: string;
  suprimidaHasta?: number;
  suprimidaPor?: string;
  suprimidaPorUid?: string;
  suprimidaEn?: MarcaTiempoServidor;
  reconocidaPor?: string;
  reconocidaPorUid?: string;
  reconocidaEn?: MarcaTiempoServidor;
}

/** pancha_memoria/{mh}/{id} (feedback del analista). */
export interface NodoMemoriaFeedback {
  tipo: 'post_intervencion' | 'correccion';
  voto: string;
  resultadoIntervencion: string | null;
  modoFallaReal: string | null;
  faenaId: string;
  accionId: string | null;
  correccion: string;
  autor: string;
  cuando: MarcaTiempoServidor;
}

/** Fila de la ruta de riesgo del brief. */
export interface FilaRutaRiesgo {
  mh: string;
  area: string;
  riesgoScore: number;
  crit: string;
  /** undefined cuando el predictivo no trae RUL (no se guarda en RTDB). */
  rulDias?: number | null;
  calidadDato: string;
}

export interface PrioridadesResumen {
  fueraCiclo28d: number;
  sapFaltaNoti: number;
  sapFaltaCtecAnexo: number;
  hallazgosActivos?: number;
  propuestasPendientes?: number;
}

/** Estado que la ronda compara con la anterior. */
export interface EstadoRonda {
  criticos: string[];
  fueraCiclo: number | null;
  dynamoxCriticos: number | null;
}

/** pancha_resumen_diario/{fecha}. Lo escriben el ciclo autónomo y la ronda (cron). */
export interface NodoResumenDiario {
  fecha: string;
  semanaPms: string;
  brief: string;
  rutaSugerida: FilaRutaRiesgo[];
  prioridades: PrioridadesResumen;
  actualizadoEn: number;
  // Ronda de turno
  cambios?: string[];
  estado?: EstadoRonda;
  accionesHoy?: number;
  rondas?: number;
  ultimaRonda?: string;
}

/** ciclos_dinamicos_v1/{mh}. */
export interface NodoCicloDinamico {
  mh: string;
  cicloSugeridoDias: 7 | 14;
  rulDias: number;
  motivo: string;
  confianza: string;
  fecha: string;
}

/** activos_criticos/{mh} (campos que lee el Worker). */
export interface NodoActivoCritico {
  criticidad?: string;
  estado?: string;
  estadoOperacional?: string;
  condicion?: string;
  detenido?: boolean;
  rpm?: number | string;
  fallaSensor?: boolean;
  sinGateway?: boolean;
  bateriaPct?: number | string;
  diasSinDescarga?: number | string;
  area?: string;
  tipoEquipo?: string;
  descripcion?: string;
  nombre?: string;
  [campo: string]: unknown;
}

/** resultados_predictivos_v1/{mh} (lo escribe el nightly de Actions). */
export interface NodoPredictivo {
  rulDias?: number | null;
  pronostico?: { diasCD?: { probable?: number }; confianza?: string };
  anomalia?: { anomalia?: boolean; score?: number | string };
  correlacion?: { esConvergente?: boolean; confianzaPct?: number; nivel?: string; [campo: string]: unknown };
  confianzaPct?: number;
  fallaSensor?: boolean;
  sinGateway?: boolean;
  bateriaPct?: number | string;
  diasSinDescarga?: number | string;
  [campo: string]: unknown;
}

/** moncon_hallazgos_v4/{id} (campos que lee el Worker). */
export interface NodoHallazgo {
  equipo?: string;
  estado?: string;
  area?: string;
  [campo: string]: unknown;
}

/** kpis_portal_v1 (PATCH de la cron cada 2 h; sin fallasEvitadas/horasEvitadas, que calcula el portal). */
export interface NodoKpisPortal {
  calculadoEn: string;
  criticosActivos: { valor: number; enAlerta: number; universo: 'activos_criticos'; universoTotal: number; etiqueta: string };
  hallazgosActivos: { valor: number; equiposUnicos: number; universo: 'hallazgos_activos_registros'; etiqueta: string };
  equiposCiclo: {
    valor: number;
    dentroCiclo: number;
    fueraCiclo: number;
    sinMedicion: number;
    fueraLinea: number;
    porcentaje: number;
    universo: 'ruta_ciclo';
    regla: 'ciclos-indice';
    fechaReferencia: string;
    etiqueta: string;
  };
  dynamox: unknown;
}

// ---------------------------------------------------------------------------
// Aviso ntfy y memoria del Durable Object
// ---------------------------------------------------------------------------

export interface AvisoNtfy {
  titulo?: string;
  mensaje?: string;
  prioridad?: string;
  tags?: string;
}

export interface ResultadoAviso {
  sent: boolean;
  status?: number;
  reason?: string;
}

export interface EntradaMemoria {
  especialista: string;
  resumen: string;
}
