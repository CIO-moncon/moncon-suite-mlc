// ============================================================================
// REGISTRO DE AUDITORÍA MONCON (solo anexar)
// ----------------------------------------------------------------------------
// - window.MonconAudit.log(modulo, accion, entidad, detalle)
// - Cada entrada se crea en moncon_auditoria_v1 con serverTimestamp() y el uid
//   real de auth.currentUser.uid (validado por reglas RTDB).
// - Las reglas impiden editar o borrar entradas: el registro es inmutable.
// ============================================================================

import { auth, db, ref, push, serverTimestamp } from './firebase-config.js';

const AUDIT_NODE = 'moncon_auditoria_v1';

async function log(modulo, accion, entidad, detalle) {
  const session = window.MonconAuth;
  const uid = (auth && auth.currentUser && auth.currentUser.uid)
    || (session && session.user && session.user.uid)
    || '';
  if (!uid) return false;

  const entry = {
    fecha: serverTimestamp(),
    usuario: uid,
    nombre: String((session && session.profile && session.profile.nombre) || ''),
    rol: String((session && session.role) || ''),
    modulo: String(modulo || ''),
    accion: String(accion || ''),
    entidad: String(entidad || '').slice(0, 160),
    detalle: String(detalle || '').slice(0, 500)
  };

  try {
    await push(ref(db, AUDIT_NODE), entry);
    return true;
  } catch (err) {
    console.warn('Auditoría no registrada:', err);
    return false;
  }
}

window.MonconAudit = { log, node: AUDIT_NODE };
