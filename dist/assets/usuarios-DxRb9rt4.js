import{e as I,d as u,c as q}from"./tarjetas-YugLJuFg.js";import"./ui-CWi3Zoxw.js";import"./tv-kpR8DJQz.js";import{sendPasswordResetEmail as ae}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";import{set as P,ref as p,update as H,get as z,query as oe,limitToLast as re,remove as D,onValue as O}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";import{o as F,d as ne}from"./pancha-router-yNj3zn7f.js";import"https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";import"https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";let x={},B={},U={};function i(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function R(e){const t=new Date(Number(e)||0);if(!e||isNaN(t.getTime()))return"—";const n=String(t.getDate()).padStart(2,"0"),o=String(t.getMonth()+1).padStart(2,"0"),a=String(t.getFullYear()).slice(-2);return`${n}-${o}-${a}`}function se(e){const t={administrador:"bg-blue-50 text-blue-700 border-blue-200",analista:"bg-purple-50 text-purple-700 border-purple-200",usuario:"bg-emerald-50 text-emerald-700 border-emerald-200"},n={administrador:"Administrador",analista:"Analista",usuario:"Usuario"};return`<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${t[e]||"bg-slate-100 text-slate-600 border-slate-200"}">${n[e]||"Sin rol"}</span>`}function c(e,t="info"){window.MonconUI.toast(e,{type:t})}function _(){const e=Object.keys(x),t=e.filter(d=>(B[d]||{}).rol==="administrador").length,n=e.filter(d=>(B[d]||{}).rol==="analista").length,o=e.filter(d=>(B[d]||{}).rol==="usuario").length,a=e.filter(d=>x[d]&&x[d].activo!==!1).length;document.getElementById("userStats").innerHTML=`
        <span class="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600 mono">${e.length} total</span>
        <span class="text-slate-400 text-xs" aria-hidden="true">·</span>
        <span class="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-700 mono">${t} admin</span>
        <span class="px-2.5 py-1 rounded-full bg-purple-50 border border-purple-200 text-[11px] font-bold text-purple-700 mono">${n} analistas</span>
        <span class="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 mono">${o} usuarios</span>
        <span class="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-500 mono">${a} activos</span>
      `,document.getElementById("userCountBadge").textContent=e.length}function W(){const e=document.getElementById("usersBody"),t=Array.from(new Set([...Object.keys(x),...Object.keys(B)]));if(!t.length){e.innerHTML='<tr><td colspan="7" class="py-8 text-center text-slate-500">Aún no hay usuarios registrados. Crea una cuenta en Firebase Authentication y registra su UID.</td></tr>',_();return}const n=t.sort((o,a)=>{const d=x[o]||{},f=x[a]||{};return String(d.nombre||"").localeCompare(String(f.nombre||""))});e.innerHTML=n.map(o=>{const a=x[o]||{},d=(B[o]||{}).rol||"",f=Array.isArray(a.areas)?a.areas.join(", "):a.areas||"",b=a.activo!==!1;return`
          <tr class="hover:bg-slate-50 transition">
            <td class="py-3 px-4">
              <div class="font-bold text-slate-900">${i(a.nombre||"Sin nombre")}</div>
              <div class="text-[10px] text-slate-400 mono">${i(o)}</div>
            </td>
            <td class="py-3 px-4 text-slate-600">${i(a.email||"—")}</td>
            <td class="py-3 px-4">${se(d)}</td>
            <td class="py-3 px-4 text-slate-500">${i(f||"—")}</td>
            <td class="py-3 px-4 text-center">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${b?"bg-emerald-50 text-emerald-700 border-emerald-200":"bg-slate-100 text-slate-500 border-slate-200"}">${b?"Activo":"Inactivo"}</span>
            </td>
            <td class="py-3 px-4 text-slate-500 mono">${R(a.actualizadoEn||a.creadoEn)}</td>
            <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
              <button data-action="reset" data-write-action="1" data-email="${i(a.email||"")}" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-semibold" title="Enviar enlace para crear o restablecer contraseña">
                <i class="fa-solid fa-key"></i>
              </button>
              <button data-action="edit" data-uid="${i(o)}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold" title="Editar perfil">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button data-action="delete" data-write-action="1" data-uid="${i(o)}" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold" title="Eliminar perfil y rol">
                <i class="fa-regular fa-trash-can"></i>
              </button>
            </td>
          </tr>
        `}).join(""),_()}function de(){const e=document.getElementById("requestsBody"),t=document.getElementById("requestCountBadge"),n=Object.entries(U).filter(([,o])=>o&&o.estado==="pendiente").sort((o,a)=>(Number(o[1].creadoEn)||0)-(Number(a[1].creadoEn)||0));if(t.textContent=n.length,!n.length){e.innerHTML='<div class="py-6 text-center text-xs text-slate-500">Sin solicitudes pendientes.</div>';return}e.innerHTML=n.map(([o,a])=>`
    <div class="p-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="font-bold text-slate-900">${i(a.nombre||"Sin nombre")}</div>
        <div class="text-[11px] text-slate-500">${i(a.email||"—")} · ${R(a.creadoEn)}</div>
        <div class="text-[10px] mt-0.5 ${a.emailVerified?"text-emerald-700":"text-amber-700"}">
          <i class="fa-solid ${a.emailVerified?"fa-circle-check":"fa-triangle-exclamation"} mr-1"></i>
          ${a.emailVerified?"Correo verificado":"Correo pendiente de verificación"}
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button data-action="approve" data-uid="${i(o)}" class="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
          <i class="fa-solid fa-user-check mr-1"></i> Aprobar
        </button>
        <button data-action="reject" data-uid="${i(o)}" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold">
          <i class="fa-solid fa-ban mr-1"></i> Rechazar
        </button>
      </div>
    </div>
  `).join("")}function X(e){const t=U[e];t&&(document.getElementById("uUid").value=e,document.getElementById("uUid").readOnly=!0,document.getElementById("uName").value=t.nombre||"",document.getElementById("uEmail").value=t.email||"",document.getElementById("uRole").value="usuario",document.getElementById("uAreas").value="",document.getElementById("uActive").checked=!0,document.getElementById("formHelp").textContent="Solicitud cargada. Elige el rol y pulsa Guardar perfil para aprobar el acceso.",window.scrollTo({top:0,behavior:"smooth"}),c("Solicitud cargada. Asigna el rol y guarda el perfil.","info"))}async function Y(e){const t=U[e];if(!(!t||!await window.MonconUI.confirm({title:"Rechazar solicitud",message:`La solicitud de ${t.nombre||t.email||e} quedará rechazada. La persona no podrá entrar hasta que la apruebes.`,confirmText:"Rechazar",tone:"danger",icon:"fa-user-xmark"})))try{await H(p(u,`solicitudes/${e}`),{estado:"rechazado",rechazadoEn:Date.now(),rechazadoPor:I.currentUser?I.currentUser.uid:""}),c("Solicitud rechazada.","success")}catch(o){console.error("Error rechazando solicitud:",o),c("No se pudo rechazar: "+o.message,"error")}}function J(e){const t=x[e]||{},n=(B[e]||{}).rol||"usuario";document.getElementById("uUid").value=e,document.getElementById("uUid").readOnly=!0,document.getElementById("uName").value=t.nombre||"",document.getElementById("uEmail").value=t.email||"",document.getElementById("uRole").value=n,document.getElementById("uAreas").value=Array.isArray(t.areas)?t.areas.join(", "):t.areas||"",document.getElementById("uActive").checked=t.activo!==!1,document.getElementById("formHelp").textContent=`Editando perfil de ${t.nombre||e}. El UID no se puede cambiar.`,window.scrollTo({top:0,behavior:"smooth"})}function j(){document.getElementById("userForm").reset(),document.getElementById("uUid").readOnly=!1,document.getElementById("uRole").value="usuario",document.getElementById("uActive").checked=!0,document.getElementById("formHelp").innerHTML='El UID se copia desde Firebase Console → Authentication → Users. Guardar aquí no crea la cuenta de Authentication; crea/actualiza su perfil y rol. <span class="block mt-1 text-amber-700 font-semibold">Si eres el único administrador, no cambies tu propio rol ni desactives tu cuenta.</span><a href="https://console.firebase.google.com/project/dashboard-vulnerabilidades-mlc/authentication/users" target="_blank" rel="noopener" class="inline-flex items-center gap-1 mt-2 text-[11px] font-semibold text-blue-700 hover:text-blue-800 hover:underline">Crear cuenta en Firebase Authentication <i class="fa-solid fa-arrow-up-right-from-square text-[9px]"></i></a>'}async function le(e){e&&e.preventDefault();const t=document.getElementById("uUid").value.trim(),n=document.getElementById("uName").value.trim(),o=document.getElementById("uEmail").value.trim(),a=document.getElementById("uRole").value,d=document.getElementById("uAreas").value,f=document.getElementById("uActive").checked;if(!t||!n||!o){c("Completa UID, nombre y correo.","error");return}const b=I.currentUser?I.currentUser.uid:"";if(t===b&&(a!=="administrador"||!f)){c("No puedes quitarte el rol de administrador ni desactivar tu propia cuenta.","error");return}const E=d.split(",").map(M=>M.trim().toUpperCase()).filter(Boolean),w=x[t]||{},A=Date.now(),$={nombre:n,email:o,areas:E,activo:f,creadoEn:Number(w.creadoEn)||A,creadoPor:w.creadoPor||b,actualizadoEn:A,actualizadoPor:b},k=U[t],C=!!k&&k.estado!=="aprobado";try{await P(p(u,`usuarios/${t}`),$),await P(p(u,`roles/${t}`),{rol:a,actualizadoEn:A,actualizadoPor:b}),C&&await H(p(u,`solicitudes/${t}`),{estado:"aprobado",aprobadoEn:A,aprobadoPor:b}),c(C?"Solicitud aprobada. El usuario ya puede ingresar con su cuenta.":"Perfil y rol guardados correctamente.","success"),j()}catch(M){console.error("Error guardando usuario:",M),c("No se pudo guardar: "+M.message,"error")}}async function Z(e){const t=String(e||"").trim();if(!t){c("El usuario no tiene correo registrado.","error");return}if(await window.MonconUI.confirm({title:"Enviar enlace de contraseña",message:`Se enviará a ${t} un enlace para crear o restablecer su contraseña. El administrador no verá ni definirá la clave.`,confirmText:"Enviar enlace",icon:"fa-key"}))try{await ae(I,t),c("Enlace enviado. La persona debe revisar su correo para crear o restablecer la contraseña.","success")}catch(o){console.error("Error enviando enlace de contraseña:",o);const a=String(o&&o.code||"");c(a==="auth/user-not-found"?"Ese correo no está registrado en Firebase Authentication. Crea primero la cuenta.":a==="auth/too-many-requests"?"Demasiados envíos. Espera unos minutos e intenta nuevamente.":a==="auth/invalid-email"?"El correo del usuario no es válido.":"No se pudo enviar el enlace: "+o.message,"error")}}async function ee(e){const t=x[e]||{},n=I.currentUser?I.currentUser.uid:"";if(e===n){c("No puedes eliminar tu propio perfil mientras tienes la sesión activa.","error");return}if(await window.MonconUI.confirm({title:"Eliminar perfil",message:`Se eliminarán el perfil y el rol de ${t.nombre||e}. La cuenta de Firebase Authentication NO se elimina.`,confirmText:"Eliminar",tone:"danger"}))try{await D(p(u,`usuarios/${e}`)),await D(p(u,`roles/${e}`)),c("Perfil y rol eliminados de la base.","success"),j()}catch(a){console.error("Error eliminando usuario:",a),c("No se pudo eliminar: "+a.message,"error")}}function ie(){O(p(u,"usuarios"),e=>{x=e.val()||{},W()},e=>{console.error("Error leyendo usuarios:",e),document.getElementById("usersBody").innerHTML='<tr><td colspan="7" class="py-8 text-center text-rose-600">No se pudieron leer los usuarios. Revisa las reglas de Firebase.</td></tr>'}),O(p(u,"roles"),e=>{B=e.val()||{},W()},e=>{console.error("Error leyendo roles:",e)}),O(p(u,"solicitudes"),e=>{U=e.val()||{},de()},e=>{console.error("Error leyendo solicitudes:",e),document.getElementById("requestsBody").innerHTML='<div class="py-6 text-center text-xs text-rose-600">No se pudieron leer las solicitudes. Revisa las reglas de Firebase.</div>'})}document.getElementById("userForm").addEventListener("submit",le);const G={reset:e=>Z(e.dataset.email),edit:e=>J(e.dataset.uid),delete:e=>ee(e.dataset.uid),approve:e=>X(e.dataset.uid),reject:e=>Y(e.dataset.uid)};document.addEventListener("click",e=>{const t=e.target.closest("[data-action]");!t||!G[t.dataset.action]||G[t.dataset.action](t)});function ce(e){const t=new Date(Number(e)||0);if(!e||isNaN(t.getTime()))return"—";const n=String(t.getHours()).padStart(2,"0"),o=String(t.getMinutes()).padStart(2,"0");return`${R(e)} ${n}:${o}`}async function te(){const e=document.getElementById("auditBody");e.innerHTML='<tr><td colspan="6" class="py-6 text-center text-slate-500">Cargando auditoría…</td></tr>';try{const n=(await z(oe(p(u,"moncon_auditoria_v1"),re(100)))).val()||{},o=Object.values(n).sort((a,d)=>(Number(d.fecha)||0)-(Number(a.fecha)||0));if(!o.length){e.innerHTML='<tr><td colspan="6" class="py-6 text-center text-slate-500">Sin registros de auditoría todavía.</td></tr>';return}e.innerHTML=o.map(a=>`
          <tr class="hover:bg-slate-50 transition">
            <td class="py-2.5 px-4 mono text-slate-500 whitespace-nowrap">${ce(a.fecha)}</td>
            <td class="py-2.5 px-4"><div class="font-semibold text-slate-800">${i(a.nombre||"—")}</div><div class="text-[10px] text-slate-400">${i(a.rol||"")}</div></td>
            <td class="py-2.5 px-4 text-slate-600">${i(a.modulo||"—")}</td>
            <td class="py-2.5 px-4 text-slate-700 font-semibold">${i(a.accion||"—")}</td>
            <td class="py-2.5 px-4 mono text-slate-600">${i(a.entidad||"—")}</td>
            <td class="py-2.5 px-4 text-slate-500">${i(a.detalle||"—")}</td>
          </tr>
        `).join("")}catch(t){console.error("Error leyendo auditoría:",t),e.innerHTML='<tr><td colspan="6" class="py-6 text-center text-rose-600">No se pudo leer la auditoría. Revisa las reglas de Firebase.</td></tr>'}}function V(){window.MonconAuth&&window.MonconAuth.role==="administrador"&&(ie(),te())}document.getElementById("auditRefresh").addEventListener("click",te);window.MonconAuth&&window.MonconAuth.user?V():document.addEventListener("moncon-auth-ready",V,{once:!0});Object.assign(window,{editUser:J,clearUserForm:j,deleteUser:ee,sendUserReset:Z,approveRequest:X,rejectRequest:Y});const N=q.pancha&&q.pancha.rutaFirebaseConfig||"configuracion_ia/pancha";function K(e,t="info"){window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast(e,t)}function L(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function ue(e){const t=String(e||"").toUpperCase();return t==="OK"?"mp-chip mp-chip--ok":t==="DESHABILITADO"?"mp-chip mp-chip--muted":t==="429"||t==="TIMEOUT"?"mp-chip mp-chip--warn":"mp-chip mp-chip--crit"}async function Q(){if(!window.MonconAuth||window.MonconAuth.role!=="administrador"||document.getElementById("panchaAdminSection"))return;const e=document.querySelector("main")||document.body,t=document.createElement("section");t.id="panchaAdminSection",t.className="glass-card mp-card rounded-2xl p-5 space-y-4 mt-6",t.innerHTML=`
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-extrabold text-[var(--mp-text)]">
          <i class="fa-solid fa-robot text-[var(--mp-accent)] mr-1.5"></i>Pancha · Proxy Open-Source y Diagnóstico de Rutas
        </h2>
        <p class="text-xs text-[var(--mp-text-muted)]">
          Cascada 100 % open source: Ollama local (opcional) → Groq (gpt-oss / Qwen) → Cloudflare Workers AI → OpenRouter (:free).
          Las API keys viven solo como secrets del Worker <code class="mono">moncon-pancha-proxy</code>.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button id="panchaAdminTestBtn" type="button" class="px-3 py-1.5 rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] hover:border-[var(--mp-accent-border)] text-xs font-bold text-[var(--mp-text)] transition">
          <i class="fa-solid fa-vial mr-1.5 text-[var(--mp-accent)]"></i>Probar Pancha
        </button>
        <button id="panchaAdminSaveBtn" type="button" data-write-action="1" class="px-3.5 py-1.5 rounded-xl bg-[var(--mp-accent)] hover:opacity-90 text-white text-xs font-bold transition">
          <i class="fa-solid fa-floppy-disk mr-1.5"></i>Guardar Configuración
        </button>
      </div>
    </div>

    <div id="panchaAdminStatus" class="hidden text-xs font-semibold px-3 py-2 rounded-xl border"></div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-1.5 md:col-span-2">
        <label for="panchaWorkerUrl" class="block text-xs font-bold text-[var(--mp-text)]">
          URL del Cloudflare Worker (<code class="mono">moncon-pancha-proxy</code>)
        </label>
        <input id="panchaWorkerUrl" type="url" autocomplete="off"
          placeholder="https://moncon-pancha-proxy.<tu-subdominio>.workers.dev"
          class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-none px-2.5 py-1.5 text-xs text-[var(--mp-text)] mono" />
      </div>

      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
        <label class="flex items-center gap-2 text-xs font-bold text-[var(--mp-text)] cursor-pointer">
          <input id="panchaOllamaEnabled" type="checkbox" class="rounded border-[var(--mp-border)]" />
          <span>Habilitar Ollama local (opcional)</span>
        </label>
        <input id="panchaOllamaEndpoint" type="url" autocomplete="off"
          placeholder="http://127.0.0.1:11434/v1/chat/completions"
          class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-none px-2.5 py-1.5 text-xs text-[var(--mp-text)] mono" />
      </div>

      <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
        <label for="panchaOllamaModel" class="block text-xs font-bold text-[var(--mp-text)]">Modelo Ollama local</label>
        <input id="panchaOllamaModel" type="text" autocomplete="off"
          placeholder="qwen2.5:7b-instruct"
          class="w-full rounded-lg bg-[var(--mp-surface)] border border-[var(--mp-border)] focus:border-[var(--mp-accent)] focus:outline-none px-2.5 py-1.5 text-xs text-[var(--mp-text)] mono" />
        <p class="text-[11px] text-[var(--mp-text-muted)]">Requiere <code class="mono">OLLAMA_ORIGINS=https://cio-moncon.github.io</code>.</p>
      </div>
    </div>

    <div class="rounded-xl bg-[var(--mp-surface-2)] border border-[var(--mp-border)] p-3 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-[var(--mp-text)]">Niveles de autonomía por herramienta y rol (0=Leer · 1=Sugerir · 2=Preparar · 3=Aprobar · 4=Auto)</span>
        <button id="panchaSaveMatrixBtn" type="button" data-write-action="1" class="mp-btn py-1 px-2.5 text-[11px]">Guardar Matriz</button>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-[11px]">
          <thead class="text-[var(--mp-text-muted)] uppercase text-[10px] border-b border-[var(--mp-border)]">
            <tr>
              <th class="py-1.5 pr-3">Herramienta MCP</th>
              <th class="py-1.5 px-2">Analista</th>
              <th class="py-1.5 px-2">Administrador</th>
            </tr>
          </thead>
          <tbody id="panchaAutonomiaMatrixBody" class="divide-y divide-[var(--mp-border)]"></tbody>
        </table>
      </div>
    </div>

    <div id="panchaDiagTableWrap" class="hidden overflow-x-auto rounded-xl border border-[var(--mp-border)]">
      <table class="w-full text-left border-collapse text-xs">
        <thead class="bg-[var(--mp-surface-2)] text-[var(--mp-text-muted)] uppercase text-[10px]">
          <tr>
            <th class="px-3 py-2 font-bold">Ruta</th>
            <th class="px-3 py-2 font-bold">Modelo</th>
            <th class="px-3 py-2 font-bold">Estado</th>
            <th class="px-3 py-2 font-bold text-right">Tiempo</th>
            <th class="px-3 py-2 font-bold">Detalle</th>
          </tr>
        </thead>
        <tbody id="panchaDiagTableBody" class="divide-y divide-[var(--mp-border)]"></tbody>
      </table>
    </div>
  `,e.appendChild(t);const n=document.getElementById("panchaWorkerUrl"),o=document.getElementById("panchaOllamaEnabled"),a=document.getElementById("panchaOllamaEndpoint"),d=document.getElementById("panchaOllamaModel"),f=document.getElementById("panchaAdminStatus"),b=document.getElementById("panchaAdminSaveBtn"),E=document.getElementById("panchaAdminTestBtn"),w=document.getElementById("panchaDiagTableWrap"),A=document.getElementById("panchaDiagTableBody"),$=document.getElementById("panchaAutonomiaMatrixBody"),k=document.getElementById("panchaSaveMatrixBtn"),C=[{name:"leerEquipo",defAnalista:0,defAdmin:0},{name:"modosFallaEquipo",defAnalista:0,defAdmin:0},{name:"crearBorradorHallazgo",defAnalista:2,defAdmin:2},{name:"crearBorradorInforme",defAnalista:2,defAdmin:2},{name:"proponerCambio",defAnalista:2,defAdmin:3}];async function M(){if(!$)return;const r=await z(p(u,`${N}/autonomiaConfig`)).catch(()=>null),s=r&&r.exists()&&r.val()||{};$.innerHTML=C.map(l=>{const g=Number(s.analista&&s.analista[l.name]!=null?s.analista[l.name]:l.defAnalista),h=Number(s.administrador&&s.administrador[l.name]!=null?s.administrador[l.name]:l.defAdmin),m=T=>[0,1,2,3,4].map(v=>`<option value="${v}" ${v===T?"selected":""}>Nivel ${v}</option>`).join("");return`
        <tr>
          <td class="py-1.5 pr-3 mono font-semibold">${l.name}</td>
          <td class="py-1.5 px-2"><select data-mat-role="analista" data-mat-tool="${l.name}" class="rounded border border-[var(--mp-border)] bg-[var(--mp-surface)] px-1.5 py-0.5 text-[11px]">${m(g)}</select></td>
          <td class="py-1.5 px-2"><select data-mat-role="administrador" data-mat-tool="${l.name}" class="rounded border border-[var(--mp-border)] bg-[var(--mp-surface)] px-1.5 py-0.5 text-[11px]">${m(h)}</select></td>
        </tr>
      `}).join("")}M().catch(()=>{}),k==null||k.addEventListener("click",async()=>{const r={usuario:{},analista:{},administrador:{}};C.forEach(s=>{r.usuario[s.name]=0}),$==null||$.querySelectorAll("select[data-mat-role]").forEach(s=>{const l=s.getAttribute("data-mat-role"),g=s.getAttribute("data-mat-tool");l&&g&&(r[l][g]=Number(s.value))}),await H(p(u,`${N}/autonomiaConfig`),r),K("Matriz de autonomía guardada.","success")});try{const r=await F(!0);n&&(n.value=r.workerUrl||""),o&&(o.checked=!!r.ollamaLocal.habilitado),a&&(a.value=r.ollamaLocal.endpoint||"http://127.0.0.1:11434/v1/chat/completions"),d&&(d.value=r.ollamaLocal.modelo||"qwen2.5:7b-instruct")}catch{}function S(r,s=!0){f&&(f.textContent=r,f.className=s?"text-xs font-semibold px-3 py-2 rounded-xl border bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok)]":"text-xs font-semibold px-3 py-2 rounded-xl border bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn)]")}b.addEventListener("click",async()=>{b.disabled=!0;try{const r=String((n==null?void 0:n.value)||"").trim().replace(/\/+$/,"");if(r&&!/^https?:\/\/.+/i.test(r)){S("La URL del Worker debe comenzar con https:// (o http://127.0.0.1 en local).",!1);return}await P(p(u,N),{workerUrl:r,ollamaLocal:{habilitado:!!(o!=null&&o.checked),endpoint:String((a==null?void 0:a.value)||"http://127.0.0.1:11434/v1/chat/completions").trim(),modelo:String((d==null?void 0:d.value)||"qwen2.5:7b-instruct").trim(),timeoutMs:2500},actualizadoEn:Date.now()}),await F(!0),window.MonconAudit&&typeof window.MonconAudit.log=="function"&&window.MonconAudit.log("pancha_ia","configurar_proxy",N,"Configuración pública de proxy Pancha actualizada (sin claves)"),S("Configuración guardada en Firebase (sin API keys).",!0),K("Configuración de Pancha actualizada.","success")}catch{S("No se pudo guardar en Firebase. Verifica permisos y reglas.",!1)}finally{b.disabled=!1}}),E.addEventListener("click",async()=>{E.disabled=!0,S("Probando cada ruta de Pancha por separado…",!0),w&&w.classList.add("hidden");try{const r=await ne({includeVision:!0});A&&w&&(A.innerHTML=r.rutas.map(s=>`
          <tr>
            <td class="px-3 py-2 font-semibold text-[var(--mp-text)]">${L(s.id)}<span class="block text-[10px] text-[var(--mp-text-muted)]">${L(s.proveedor)}${s.soportaVision?" · Visión":""}</span></td>
            <td class="px-3 py-2 mono text-[11px] text-[var(--mp-text)]">${L(s.modelo)}</td>
            <td class="px-3 py-2"><span class="${ue(s.estado)}">${L(s.estado)}</span></td>
            <td class="px-3 py-2 text-right mono text-[11px] text-[var(--mp-text)]">${s.latenciaMs?`${s.latenciaMs} ms`:"—"}</td>
            <td class="px-3 py-2 text-[11px] text-[var(--mp-text-muted)]">${L(s.detalle||"")}</td>
          </tr>
        `).join(""),w.classList.remove("hidden")),S(r.ok?`Diagnóstico completado: ${r.operativas} de ${r.total} rutas operativas.`:`Ninguna ruta respondió OK (0/${r.total}). Revisa la tabla y la consola.`,r.ok)}catch(r){S(`Error al diagnosticar: ${r&&r.message?r.message:"desconocido"}`,!1)}finally{E.disabled=!1}}),(async()=>{const r=await z(p(u,"pancha_feedback")).catch(()=>null),s=r&&r.exists()?Object.values(r.val()||{}):[],l={},g={};for(const m of s){if(!m||typeof m!="object")continue;const T=m.voto==="util"||m.voto==="confirmado_terreno"||m.confirmadoTerreno===!0,v=String(m.especialista||"general"),y=String(m.modelo||"cascada");l[v]||(l[v]={ok:0,total:0}),g[y]||(g[y]={ok:0,total:0}),l[v].total+=1,g[y].total+=1,T&&(l[v].ok+=1,g[y].ok+=1)}let h=document.getElementById("panchaCertezaPanel");if(!h&&E&&E.parentElement&&(h=document.createElement("div"),h.id="panchaCertezaPanel",h.className="mt-3 rounded-xl border border-[var(--mp-border)] bg-[var(--mp-surface-2)] p-3 text-xs",E.parentElement.appendChild(h)),h){const m=T=>Object.entries(T).map(([v,y])=>`${L(v)}: ${y.total?Math.round(y.ok/y.total*100):0}% (${y.ok}/${y.total})`).join(" · ")||"Sin feedback aún";h.innerHTML=`<strong>Certeza reportada:</strong> Especialistas: ${m(l)} | Modelos: ${m(g)}`}})().catch(()=>{})}window.MonconAuth&&window.MonconAuth.user?Q():document.addEventListener("moncon-auth-ready",Q,{once:!0});
