// ============================================================================
// pancha-rtdb-chat.js — Acceso a Firebase del chat de PanchItA
// ----------------------------------------------------------------------------
// - lectorRtdb: SOLO lectura (get / consulta por campo / ventana) para las
//   herramientas del chat; respeta las reglas de Firebase del usuario.
// - escritorHallazgos: la ÚNICA escritura del chat. Solo la llama
//   confirmarPropuesta (pancha-acciones.js) después del clic del usuario en
//   «Confirmar y guardar». Queda en la auditoría y se puede deshacer mientras
//   nadie modifique el hallazgo. El historial del chat nunca va a RTDB.
// ============================================================================

import { db, ref, get, update, query, orderByChild, equalTo, startAt, limitToLast } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';

const NODE_HALLAZGOS = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones && CONFIG_PLANTA.firebase.colecciones.hallazgos) || 'moncon_hallazgos_v4';

// Lector de SOLO lectura para las herramientas del chat (reglas de Firebase del usuario).
export const lectorRtdb = {
  async get(ruta) {
    const snap = await get(ref(db, ruta));
    return snap.exists() ? snap.val() : null;
  },
  async queryEq(nodo, campo, valor) {
    const snap = await get(query(ref(db, nodo), orderByChild(campo), equalTo(valor)));
    return snap.exists() ? (snap.val() || {}) : {};
  },
  async queryRange(ruta, { orderBy = '$key', startAt: desde, limitToLast: n } = {}) {
    const partes = [];
    if (orderBy && orderBy !== '$key') {
      partes.push(orderByChild(orderBy));
      if (desde !== undefined) partes.push(startAt(desde));
    }
    if (n) partes.push(limitToLast(Number(n)));
    const snap = await get(partes.length ? query(ref(db, ruta), ...partes) : ref(db, ruta));
    return snap.exists() ? (snap.val() || {}) : {};
  }
};

export function jsonEstable(v) {
  if (Array.isArray(v)) return `[${v.map(jsonEstable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${jsonEstable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

// Única escritura del chat: un hallazgo que el usuario confirmó con su clic.
// Se registra en la auditoría y se puede deshacer mientras nadie lo modifique.
export const escritorHallazgos = {
  async crearHallazgo(registro) {
    try {
      await update(ref(db, NODE_HALLAZGOS), { [registro.id]: registro });
    } catch (e) {
      return { ok: false, error: /permission|denied/i.test(String(e && e.message)) ? 'SIN_PERMISO' : 'ESCRITURA_FALLIDA' };
    }
    try { if (window.MonconAudit) window.MonconAudit.log('pancha', 'crear_hallazgo_confirmado', registro.equipo, `${registro.id} · ${registro.severidad}`); } catch (_) {}
    return {
      ok: true,
      id: registro.id,
      deshacer: async () => {
        const snap = await get(ref(db, `${NODE_HALLAZGOS}/${registro.id}`));
        if (!snap.exists()) return { ok: true };
        if (jsonEstable(snap.val()) !== jsonEstable(registro)) return { ok: false, error: 'MODIFICADO' };
        await update(ref(db, NODE_HALLAZGOS), { [registro.id]: null });
        try { if (window.MonconAudit) window.MonconAudit.log('pancha', 'deshacer_hallazgo', registro.equipo, registro.id); } catch (_) {}
        return { ok: true };
      }
    };
  }
};

