// ============================================================================
// js/usuarios-admin.js — Administración de usuarios, roles y solicitudes
// Extraído desde usuarios.html para modularidad y caché separada.
// ============================================================================

    import { db, ref, onValue, set, remove, update, auth, get, query, limitToLast } from './firebase-config.js';
    import { escuchar } from './rtdb-lectura.js?v=2026-12-30v2';
    import { sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

    let profiles = {};
    let roles = {};
    let solicitudes = {};
    let loadedProfiles = false;
    let loadedRoles = false;

    import { escapeHtml } from './utils.js?v=2026-12-22f';

    function fmtTs(ts) {
      const d = new Date(Number(ts) || 0);
      if (!ts || isNaN(d.getTime())) return '—';
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yy = String(d.getFullYear()).slice(-2);
      return `${dd}-${mm}-${yy}`;
    }

    function roleBadge(role) {
      const map = {
        administrador: 'bg-blue-50 text-blue-700 border-blue-200',
        analista: 'bg-purple-50 text-purple-700 border-purple-200',
        usuario: 'bg-emerald-50 text-emerald-700 border-emerald-200'
      };
      const labels = { administrador: 'Administrador', analista: 'Analista', usuario: 'Usuario' };
      return `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${map[role] || 'bg-slate-100 text-slate-600 border-slate-200'}">${labels[role] || 'Sin rol'}</span>`;
    }

    function showToast(message, type = 'info') {
      window.MonconUI.toast(message, { type });
    }

    function renderStats() {
      const list = Object.keys(profiles);
      const admins = list.filter(uid => (roles[uid] || {}).rol === 'administrador').length;
      const analysts = list.filter(uid => (roles[uid] || {}).rol === 'analista').length;
      const users = list.filter(uid => (roles[uid] || {}).rol === 'usuario').length;
      const active = list.filter(uid => profiles[uid] && profiles[uid].activo !== false).length;

      document.getElementById('userStats').innerHTML = `
        <span class="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600 mono">${list.length} total</span>
        <span class="text-slate-400 text-xs" aria-hidden="true">·</span>
        <span class="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-700 mono">${admins} admin</span>
        <span class="px-2.5 py-1 rounded-full bg-purple-50 border border-purple-200 text-[11px] font-bold text-purple-700 mono">${analysts} analistas</span>
        <span class="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 mono">${users} usuarios</span>
        <span class="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-500 mono">${active} activos</span>
      `;
      document.getElementById('userCountBadge').textContent = list.length;
    }

    function renderUsers() {
      const tbody = document.getElementById('usersBody');
      const uids = Array.from(new Set([...Object.keys(profiles), ...Object.keys(roles)]));

      if (!uids.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-slate-500">Aún no hay usuarios registrados. Crea una cuenta en Firebase Authentication y registra su UID.</td></tr>';
        renderStats();
        return;
      }

      const ordered = uids.sort((a, b) => {
        const pa = profiles[a] || {}, pb = profiles[b] || {};
        return String(pa.nombre || '').localeCompare(String(pb.nombre || ''));
      });

      tbody.innerHTML = ordered.map(uid => {
        const p = profiles[uid] || {};
        const role = (roles[uid] || {}).rol || '';
        const areas = Array.isArray(p.areas) ? p.areas.join(', ') : (p.areas || '');
        const active = p.activo !== false;
        return `
          <tr class="hover:bg-slate-50 transition">
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900">${escapeHtml(p.nombre || 'Sin nombre')}</div>
              <div class="text-[10px] text-slate-400 mono">${escapeHtml(uid)}</div>
            </td>
            <td class="py-3 px-4 text-slate-600">${escapeHtml(p.email || '—')}</td>
            <td class="py-3 px-4">${roleBadge(role)}</td>
            <td class="py-3 px-4 text-slate-500">${escapeHtml(areas || '—')}</td>
            <td class="py-3 px-4 text-center">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}">${active ? 'Activo' : 'Inactivo'}</span>
            </td>
            <td class="py-3 px-4 text-slate-500 mono">${fmtTs(p.actualizadoEn || p.creadoEn)}</td>
            <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
              <button data-action="reset" data-write-action="1" data-email="${escapeHtml(p.email || '')}" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-semibold" title="Enviar enlace para crear o restablecer contraseña">
                <i class="fa-solid fa-key"></i>
              </button>
              <button data-action="edit" data-uid="${escapeHtml(uid)}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold" title="Editar perfil">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button data-action="delete" data-write-action="1" data-uid="${escapeHtml(uid)}" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold" title="Eliminar perfil y rol">
                <i class="fa-regular fa-trash-can"></i>
              </button>
            </td>
          </tr>
        `;
      }).join('');

      renderStats();
    }

    function renderRequests() {
  const body = document.getElementById('requestsBody');
  const badge = document.getElementById('requestCountBadge');
  const pending = Object.entries(solicitudes)
    .filter(([, r]) => r && r.estado === 'pendiente')
    .sort((a, b) => (Number(a[1].creadoEn) || 0) - (Number(b[1].creadoEn) || 0));

  badge.textContent = pending.length;

  if (!pending.length) {
    body.innerHTML = '<div class="py-6 text-center text-xs text-slate-500">Sin solicitudes pendientes.</div>';
    return;
  }

  body.innerHTML = pending.map(([uid, r]) => `
    <div class="p-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="font-bold text-slate-900">${escapeHtml(r.nombre || 'Sin nombre')}</div>
        <div class="text-[11px] text-slate-500">${escapeHtml(r.email || '—')} · ${fmtTs(r.creadoEn)}</div>
        <div class="text-[10px] mt-0.5 ${r.emailVerified ? 'text-emerald-700' : 'text-amber-700'}">
          <i class="fa-solid ${r.emailVerified ? 'fa-circle-check' : 'fa-triangle-exclamation'} mr-1"></i>
          ${r.emailVerified ? 'Correo verificado' : 'Correo pendiente de verificación'}
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button data-action="approve" data-uid="${escapeHtml(uid)}" class="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
          <i class="fa-solid fa-user-check mr-1"></i> Aprobar
        </button>
        <button data-action="reject" data-uid="${escapeHtml(uid)}" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold">
          <i class="fa-solid fa-ban mr-1"></i> Rechazar
        </button>
      </div>
    </div>
  `).join('');
}

function approveRequest(uid) {
  const r = solicitudes[uid];
  if (!r) return;
  document.getElementById('uUid').value = uid;
  document.getElementById('uUid').readOnly = true;
  document.getElementById('uName').value = r.nombre || '';
  document.getElementById('uEmail').value = r.email || '';
  document.getElementById('uRole').value = 'usuario';
  document.getElementById('uAreas').value = '';
  document.getElementById('uActive').checked = true;
  document.getElementById('formHelp').textContent = 'Solicitud cargada. Elige el rol y pulsa Guardar perfil para aprobar el acceso.';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  showToast('Solicitud cargada. Asigna el rol y guarda el perfil.', 'info');
}

async function rejectRequest(uid) {
  const r = solicitudes[uid];
  if (!r) return;
  const ok = await window.MonconUI.confirm({
    title: 'Rechazar solicitud',
    message: `La solicitud de ${r.nombre || r.email || uid} quedará rechazada. La persona no podrá entrar hasta que la apruebes.`,
    confirmText: 'Rechazar',
    tone: 'danger',
    icon: 'fa-user-xmark'
  });
  if (!ok) return;

  try {
    await update(ref(db, `solicitudes/${uid}`), {
      estado: 'rechazado',
      rechazadoEn: Date.now(),
      rechazadoPor: auth.currentUser ? auth.currentUser.uid : ''
    });
    showToast('Solicitud rechazada.', 'success');
  } catch (err) {
    console.error('Error rechazando solicitud:', err);
    showToast('No se pudo rechazar: ' + err.message, 'error');
  }
}

function editUser(uid) {
      const p = profiles[uid] || {};
      const role = (roles[uid] || {}).rol || 'usuario';
      document.getElementById('uUid').value = uid;
      document.getElementById('uUid').readOnly = true;
      document.getElementById('uName').value = p.nombre || '';
      document.getElementById('uEmail').value = p.email || '';
      document.getElementById('uRole').value = role;
      document.getElementById('uAreas').value = Array.isArray(p.areas) ? p.areas.join(', ') : (p.areas || '');
      document.getElementById('uActive').checked = p.activo !== false;
      document.getElementById('formHelp').textContent = `Editando perfil de ${p.nombre || uid}. El UID no se puede cambiar.`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function clearUserForm() {
      document.getElementById('userForm').reset();
      document.getElementById('uUid').readOnly = false;
      document.getElementById('uRole').value = 'usuario';
      document.getElementById('uActive').checked = true;
      document.getElementById('formHelp').innerHTML = 'El UID se copia desde Firebase Console → Authentication → Users. Guardar aquí no crea la cuenta de Authentication; crea/actualiza su perfil y rol. <span class="block mt-1 text-amber-700 font-semibold">Si eres el único administrador, no cambies tu propio rol ni desactives tu cuenta.</span><a href="https://console.firebase.google.com/project/dashboard-vulnerabilidades-mlc/authentication/users" target="_blank" rel="noopener" class="inline-flex items-center gap-1 mt-2 text-[11px] font-semibold text-blue-700 hover:text-blue-800 hover:underline">Crear cuenta en Firebase Authentication <i class="fa-solid fa-arrow-up-right-from-square text-[9px]"></i></a>';
    }

    async function saveUser(event) {
      if (event) event.preventDefault();

      const uid = document.getElementById('uUid').value.trim();
      const nombre = document.getElementById('uName').value.trim();
      const email = document.getElementById('uEmail').value.trim();
      const rol = document.getElementById('uRole').value;
      const areasRaw = document.getElementById('uAreas').value;
      const activo = document.getElementById('uActive').checked;

      if (!uid || !nombre || !email) {
        showToast('Completa UID, nombre y correo.', 'error');
        return;
      }

      const adminUid = auth.currentUser ? auth.currentUser.uid : '';

      // Evita que el administrador se bloquee a sí mismo la suite.
      if (uid === adminUid && (rol !== 'administrador' || !activo)) {
        showToast('No puedes quitarte el rol de administrador ni desactivar tu propia cuenta.', 'error');
        return;
      }

      const areas = areasRaw.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      const previous = profiles[uid] || {};
      const now = Date.now();

      const profile = {
        nombre,
        email,
        areas,
        activo,
        creadoEn: Number(previous.creadoEn) || now,
        creadoPor: previous.creadoPor || adminUid,
        actualizadoEn: now,
        actualizadoPor: adminUid
      };

      const request = solicitudes[uid];
      // Una solicitud pendiente o rechazada queda aprobada al guardar su perfil.
      const approvedNow = !!request && request.estado !== 'aprobado';

      try {
        await set(ref(db, `usuarios/${uid}`), profile);
        await set(ref(db, `roles/${uid}`), {
          rol,
          actualizadoEn: now,
          actualizadoPor: adminUid
        });

        if (approvedNow) {
          await update(ref(db, `solicitudes/${uid}`), {
            estado: 'aprobado',
            aprobadoEn: now,
            aprobadoPor: adminUid
          });
        }

        showToast(approvedNow
          ? 'Solicitud aprobada. El usuario ya puede ingresar con su cuenta.'
          : 'Perfil y rol guardados correctamente.', 'success');
        clearUserForm();
      } catch (err) {
        console.error('Error guardando usuario:', err);
        showToast('No se pudo guardar: ' + err.message, 'error');
      }
    }

    async function sendUserReset(email) {
      const target = String(email || '').trim();
      if (!target) {
        showToast('El usuario no tiene correo registrado.', 'error');
        return;
      }
      const ok = await window.MonconUI.confirm({
        title: 'Enviar enlace de contraseña',
        message: `Se enviará a ${target} un enlace para crear o restablecer su contraseña. El administrador no verá ni definirá la clave.`,
        confirmText: 'Enviar enlace',
        icon: 'fa-key'
      });
      if (!ok) return;

      try {
        await sendPasswordResetEmail(auth, target);
        showToast('Enlace enviado. La persona debe revisar su correo para crear o restablecer la contraseña.', 'success');
      } catch (err) {
        console.error('Error enviando enlace de contraseña:', err);
        const code = String(err && err.code || '');
        if (code === 'auth/user-not-found') {
          showToast('Ese correo no está registrado en Firebase Authentication. Crea primero la cuenta.', 'error');
        } else if (code === 'auth/too-many-requests') {
          showToast('Demasiados envíos. Espera unos minutos e intenta nuevamente.', 'error');
        } else if (code === 'auth/invalid-email') {
          showToast('El correo del usuario no es válido.', 'error');
        } else {
          showToast('No se pudo enviar el enlace: ' + err.message, 'error');
        }
      }
    }

    async function deleteUser(uid) {
      const p = profiles[uid] || {};
      const adminUid = auth.currentUser ? auth.currentUser.uid : '';
      if (uid === adminUid) {
        showToast('No puedes eliminar tu propio perfil mientras tienes la sesión activa.', 'error');
        return;
      }
      const ok = await window.MonconUI.confirm({
        title: 'Eliminar perfil',
        message: `Se eliminarán el perfil y el rol de ${p.nombre || uid}. La cuenta de Firebase Authentication NO se elimina.`,
        confirmText: 'Eliminar',
        tone: 'danger'
      });
      if (!ok) return;

      try {
        await remove(ref(db, `usuarios/${uid}`));
        await remove(ref(db, `roles/${uid}`));
        showToast('Perfil y rol eliminados de la base.', 'success');
        clearUserForm();
      } catch (err) {
        console.error('Error eliminando usuario:', err);
        showToast('No se pudo eliminar: ' + err.message, 'error');
      }
    }

    function loadData() {
      escuchar(() => onValue(ref(db, 'usuarios'), (snap) => {
        profiles = snap.val() || {};
        loadedProfiles = true;
        renderUsers();
      }, (err) => {
        console.error('Error leyendo usuarios:', err);
        document.getElementById('usersBody').innerHTML = '<tr><td colspan="7" class="py-8 text-center text-rose-600">No se pudieron leer los usuarios. Revisa las reglas de Firebase.</td></tr>';
      }));

      escuchar(() => onValue(ref(db, 'roles'), (snap) => {
        roles = snap.val() || {};
        loadedRoles = true;
        renderUsers();
      }, (err) => {
        console.error('Error leyendo roles:', err);
      }));

      escuchar(() => onValue(ref(db, 'solicitudes'), (snap) => {
        solicitudes = snap.val() || {};
        renderRequests();
      }, (err) => {
        console.error('Error leyendo solicitudes:', err);
        document.getElementById('requestsBody').innerHTML = '<div class="py-6 text-center text-xs text-rose-600">No se pudieron leer las solicitudes. Revisa las reglas de Firebase.</div>';
      }));
    }

    document.getElementById('userForm').addEventListener('submit', saveUser);

    const userActions = {
      reset: (el) => sendUserReset(el.dataset.email),
      edit: (el) => editUser(el.dataset.uid),
      delete: (el) => deleteUser(el.dataset.uid),
      approve: (el) => approveRequest(el.dataset.uid),
      reject: (el) => rejectRequest(el.dataset.uid)
    };

    document.addEventListener('click', (event) => {
      const el = event.target.closest('[data-action]');
      if (!el || !userActions[el.dataset.action]) return;
      userActions[el.dataset.action](el);
    });

    function fmtDateTime(ts) {
      const d = new Date(Number(ts) || 0);
      if (!ts || isNaN(d.getTime())) return '—';
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return `${fmtTs(ts)} ${hh}:${mi}`;
    }

    async function loadAudit() {
      const body = document.getElementById('auditBody');
      body.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-slate-500">Cargando auditoría…</td></tr>';
      try {
        const snap = await get(query(ref(db, 'moncon_auditoria_v1'), limitToLast(100)));
        const data = snap.val() || {};
        const entries = Object.values(data).sort((a, b) => (Number(b.fecha) || 0) - (Number(a.fecha) || 0));
        if (!entries.length) {
          body.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-slate-500">Sin registros de auditoría todavía.</td></tr>';
          return;
        }
        body.innerHTML = entries.map(e => `
          <tr class="hover:bg-slate-50 transition">
            <td class="py-2.5 px-4 mono text-slate-500 whitespace-nowrap">${fmtDateTime(e.fecha)}</td>
            <td class="py-2.5 px-4"><div class="font-semibold text-slate-800">${escapeHtml(e.nombre || '—')}</div><div class="text-[10px] text-slate-400">${escapeHtml(e.rol || '')}</div></td>
            <td class="py-2.5 px-4 text-slate-600">${escapeHtml(e.modulo || '—')}</td>
            <td class="py-2.5 px-4 text-slate-700 font-semibold">${escapeHtml(e.accion || '—')}</td>
            <td class="py-2.5 px-4 mono text-slate-600">${escapeHtml(e.entidad || '—')}</td>
            <td class="py-2.5 px-4 text-slate-500">${escapeHtml(e.detalle || '—')}</td>
          </tr>
        `).join('');
      } catch (err) {
        console.error('Error leyendo auditoría:', err);
        body.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-rose-600">No se pudo leer la auditoría. Revisa las reglas de Firebase.</td></tr>';
      }
    }

    function startData() {
      if (window.MonconAuth && window.MonconAuth.role === 'administrador') {
        loadData();
        loadAudit();
      }
    }

    document.getElementById('auditRefresh').addEventListener('click', loadAudit);

    if (window.MonconAuth && window.MonconAuth.user) {
      startData();
    } else {
      document.addEventListener('moncon-auth-ready', startData, { once: true });
    }

    Object.assign(window, { editUser, clearUserForm, deleteUser, sendUserReset, approveRequest, rejectRequest });
document.getElementById('btnClearUserForm')?.addEventListener('click', clearUserForm);
