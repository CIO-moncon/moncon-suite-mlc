import{e as w,d as S,c as T}from"./tarjetas-YugLJuFg.js";import{setPersistence as st,browserLocalPersistence as lt,onAuthStateChanged as Fe,signOut as M,sendPasswordResetEmail as ct,signInWithEmailAndPassword as dt,sendEmailVerification as Re,createUserWithEmailAndPassword as ut,updateProfile as mt,deleteUser as pt}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";import{get as R,ref as L,set as J,onValue as ke,onDisconnect as ft,remove as Pe,update as Se}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";const gt={administrador:"Administrador",analista:"Analista",usuario:"Usuario"},bt={administrador:["*"],analista:["hallazgo.write","ciclo.write","rul.write","report.export","audit.read"],usuario:["view"]};let y=null,ie=null,se=null,N="",F="",D=!1;const ge="moncon_session_cache_v1",Q="moncon_offline_auth_v1";let de=null,ue=null,le=!1;function ht(e,t,n){const a=JSON.stringify({uid:e.uid,email:e.email||"",displayName:e.displayName||"",profile:t,role:n,savedAt:Date.now()});try{sessionStorage.setItem(ge,a)}catch{}try{localStorage.setItem(Q,a)}catch{}}function xt(){try{const e=sessionStorage.getItem(ge)||localStorage.getItem(Q);if(!e)return null;const t=JSON.parse(e);return t&&t.uid&&t.profile&&t.role?t:null}catch{return null}}function Le(e){try{const t=localStorage.getItem(Q);if(!t)return null;const n=JSON.parse(t);return!n||!n.uid||!n.profile||!n.role||e&&n.uid!==e?null:n}catch{return null}}function He(){try{sessionStorage.removeItem(ge)}catch{}try{localStorage.removeItem(Q)}catch{}["moncon_gemini_api_key","gemini_api_key","moncon_groq_api_key","moncon_openrouter_api_key","moncon_hf_api_key","moncon_cerebras_api_key"].forEach(e=>{try{localStorage.removeItem(e)}catch{}})}function be(){return/(?:^|\/)index\.html$/.test(window.location.pathname)||/\/$/.test(window.location.pathname)}function De(e){return gt[e]||"Sin rol"}function Ae(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function vt(e){const t=String(e&&e.code||"");return t==="auth/invalid-credential"||t==="auth/wrong-password"||t==="auth/user-not-found"?"Correo o clave incorrectos.":t==="auth/operation-not-allowed"?"El acceso con correo y clave no está habilitado en Firebase. Contacta al administrador.":t==="auth/too-many-requests"?"Demasiados intentos. Espera unos minutos y vuelve a intentar.":t==="auth/network-request-failed"?"Sin conexión con Firebase. Revisa tu red e intenta nuevamente.":t==="auth/invalid-email"?"El correo ingresado no es válido.":"No fue posible iniciar sesión. Intenta nuevamente."}function ee(e){return`
    <div class="relative min-h-screen w-full overflow-hidden bg-[#06152B]">
      <img src="./assets/login-industrial.jpg" alt="" aria-hidden="true"
        class="absolute inset-0 h-full w-full object-cover object-center opacity-40 blur-[2px] scale-105" />
      <div class="absolute inset-0 bg-gradient-to-r from-[#04101F]/97 via-[#06152B]/93 to-[#06152B]/45"></div>
      <div class="absolute inset-0 bg-[radial-gradient(circle_at_78%_18%,rgba(14,165,233,0.16),transparent_45%)]"></div>

      <div class="relative z-10 min-h-screen flex items-center justify-center px-4 py-8 sm:px-6 lg:px-10">
        <div class="w-full max-w-6xl grid lg:grid-cols-[1.15fr_0.85fr] items-center gap-10 lg:gap-16">
          <div class="hidden lg:block text-white">
            <div class="inline-flex items-center rounded-2xl bg-white px-5 py-3.5 shadow-2xl ring-1 ring-white/30">
              <img src="./assets/logo-cpf.png" alt="CPF Ingeniería Ltda" class="h-14 w-auto" />
            </div>

            <div class="mt-9 flex items-center gap-3">
              <span class="h-px w-10 bg-sky-400/70"></span>
              <p class="text-[11px] font-bold uppercase tracking-[0.24em] text-sky-300">Mina Los Colorados · Gestión de activos</p>
            </div>

            <h2 class="mt-4 max-w-[640px] text-4xl xl:text-[2.55rem] font-extrabold tracking-tight leading-[1.1]">
              Confiabilidad operacional,<br />con visión de punta a punta.
            </h2>

            <p class="mt-4 max-w-lg text-sm leading-relaxed text-slate-100">
              Suite integral de monitoreo de condiciones y confiabilidad de Mina Los Colorados.
              Conecta la captura en terreno (App móvil offline) con la Sala de Monitoreo, análisis predictivo,
              telemetría y control de gestión SAP para anticipar fallas y sostener la disponibilidad de planta.
            </p>

            <ul class="mt-6 max-w-lg space-y-3">
              <li class="flex gap-3">
                <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-sky-300">
                  <i class="fa-solid fa-mobile-screen-button"></i>
                </span>
                <div>
                  <p class="text-sm font-semibold text-white">App Terreno PWA Offline &amp; Hallazgos en Tiempo Real</p>
                  <p class="text-xs text-blue-50 mt-0.5">Reporte sin señal con fotos, videos cortos, placas, voz, GPS, ruta por área y alertas inmediatas en Sala.</p>
                </div>
              </li>
              <li class="flex gap-3">
                <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-sky-300">
                  <i class="fa-solid fa-wave-square"></i>
                </span>
                <div>
                  <p class="text-sm font-semibold text-white">Mediciones por TAG, RUF/RUL &amp; Espectros IA</p>
                  <p class="text-xs text-blue-50 mt-0.5">Historial de vibraciones, °C y CF+ por punto (L/A Der · L/B Izq), severidad ISO (A1/A2), tendencias y diagnóstico espectral IA.</p>
                </div>
              </li>
              <li class="flex gap-3">
                <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-sky-300">
                  <i class="fa-solid fa-gauge-high"></i>
                </span>
                <div>
                  <p class="text-sm font-semibold text-white">Ciclos PMS, Control SAP &amp; Informes OM</p>
                  <p class="text-xs text-blue-50 mt-0.5">Cumplimiento de ciclos por área, adherencia semanal PMS, cierres CTEC, respaldos PDF y hoja de vida 360°.</p>
                </div>
              </li>
              <li class="flex gap-3">
                <span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-sky-300">
                  <i class="fa-solid fa-tower-broadcast"></i>
                </span>
                <div>
                  <p class="text-sm font-semibold text-white">Sensores Dynamox, Mapa de Planta &amp; Biblioteca</p>
                  <p class="text-xs text-blue-50 mt-0.5">Telemetría inalámbrica, mapa satelital multi-nivel de criticidad, bad actors, fallas evitadas y fichas técnicas.</p>
                </div>
              </li>
            </ul>

            <div class="mt-9 flex flex-wrap items-center gap-2 text-[10px] font-semibold text-blue-100/80">
              <span class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
                <i class="fa-solid fa-certificate text-sky-300"></i> ISO 20816-3
              </span>
              <span class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
                <i class="fa-solid fa-shield-halved text-sky-300"></i> Firebase Auth
              </span>
              <span class="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
                <i class="fa-solid fa-fingerprint text-sky-300"></i> Trazabilidad por rol
              </span>
            </div>

            <p class="mt-10 text-[11px] text-blue-100/80">© 2026 CPF Ingeniería Ltda · Equipo de Monitoreo de Condiciones</p>
          <p class="mt-1 text-[11px] text-blue-100/85">Desarrollado por <strong class="font-semibold text-white">Francisco Leiva</strong></p>
          </div>

          <div class="w-full max-w-md mx-auto lg:ml-auto">
            <div class="lg:hidden text-center mb-6">
              <div class="inline-flex items-center rounded-2xl bg-white px-5 py-3.5 shadow-2xl">
                <img src="./assets/logo-cpf.png" alt="CPF Ingeniería Ltda" class="h-12 w-auto" />
              </div>
              <p class="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">Mina Los Colorados · CMP</p>
              <p class="mt-1 text-xs text-blue-100/75 max-w-xs mx-auto">Ciclos · Hallazgos · RUF/RUL · Reportes</p>
              <p class="mt-2 text-[11px] text-blue-100/85 max-w-xs mx-auto leading-relaxed">Monitoreo de condiciones, seguimiento y prognosis en una sola suite.</p>
            </div>
            ${e}
            <p class="mt-4 text-center text-[11px] text-blue-100/85">
              <span class="inline-block rounded-full bg-black/35 px-3 py-1 backdrop-blur-sm">CPF Ingeniería Ltda · Mina Los Colorados</span>
              <span class="mt-2 block text-[11px] text-blue-100/85">Desarrollado por <strong class="font-semibold text-white">Francisco Leiva</strong></span>
            </p>
          </div>
        </div>
      </div>
    </div>
  `}function yt(){const e=document.getElementById("authGate");e&&e.remove()}function wt(){if(document.getElementById("authGate"))return;const e=document.createElement("div");e.id="authGate",e.className="fixed inset-0 z-[9999] overflow-y-auto bg-[#071A33]",e.innerHTML=ee(`
    <div class="rounded-2xl border border-slate-200 border-t-4 border-t-blue-600 bg-white p-8 shadow-2xl text-center space-y-4">
      <div class="flex justify-center">
        <div class="h-10 w-10 rounded-full border-4 border-blue-100 border-t-blue-600 animate-spin"></div>
      </div>
      <div>
        <p class="text-sm font-extrabold text-slate-900">Validando sesión</p>
        <p class="text-xs text-slate-500 mt-1">Conectando con Firebase Authentication…</p>
      </div>
    </div>
  `),document.body.appendChild(e),document.documentElement.classList.add("auth-pending")}function Ue(e=""){const t=document.getElementById("authGate");if(t&&t.remove(),!e&&F&&(e=F),!e)try{const p=new URL(window.location.href),x=p.searchParams.get("auth_error");x&&(e=x,p.searchParams.delete("auth_error"),window.history.replaceState({},"",p))}catch{}e&&(F=e);const n=document.createElement("div");n.id="authGate",n.className="fixed inset-0 z-[9999] overflow-y-auto bg-[#071A33]",n.innerHTML=ee(`
    <div class="rounded-2xl border border-slate-200/80 border-t-4 border-t-blue-600 bg-white/90 backdrop-blur-xl p-6 sm:p-8 shadow-[0_30px_80px_-20px_rgba(2,6,23,0.65)] space-y-5">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 shrink-0 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 text-lg">
            <i class="fa-solid fa-shield-halved"></i>
          </div>
          <div>
            <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-700">Acceso seguro</p>
            <h1 class="text-lg font-extrabold leading-tight text-slate-900">Suite de Monitoreo</h1>
          </div>
        </div>
        <span class="hidden sm:inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">
          <i class="fa-solid fa-lock text-[9px] text-emerald-600"></i> Firebase
        </span>
      </div>

      <p class="text-xs leading-relaxed text-slate-500">
        Accede con tu cuenta corporativa. Tus permisos dependen de tu rol y se validan en cada consulta a la base de datos.
      </p>

      <form id="authForm" class="space-y-4" autocomplete="on" novalidate>
        <div>
          <label for="authEmail" class="block text-xs font-semibold text-slate-700 mb-1">Correo corporativo</label>
          <div class="relative">
            <i class="fa-regular fa-envelope absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input id="authEmail" type="email" required autocomplete="username"
              class="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="nombre@cpf.cl" />
          </div>
        </div>

        <div>
          <label for="authPassword" class="block text-xs font-semibold text-slate-700 mb-1">Clave</label>
          <div class="relative">
            <i class="fa-solid fa-key absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input id="authPassword" type="password" required autocomplete="current-password"
              class="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-10 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="••••••••" />
            <button type="button" id="authToggle" title="Mostrar u ocultar la clave"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 px-1">
              <i class="fa-regular fa-eye"></i>
            </button>
          </div>
        </div>

        <p id="authError" class="${e?"":"hidden"} text-xs text-rose-600 font-semibold">${e||""}</p>

        <button type="submit" id="authSubmit"
          class="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition shadow-lg shadow-blue-600/25 disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2">
          <i class="fa-solid fa-arrow-right-to-bracket text-xs"></i>
          <span id="authSubmitLabel">Ingresar</span>
        </button>
      </form>

      <div class="text-center">
        <button type="button" id="authReset" class="text-[11px] font-semibold text-blue-700 hover:text-blue-800 hover:underline">
          ¿Primera vez o olvidaste tu clave? Crear / restablecer contraseña
        </button>
      </div>

      <p id="authInfo" class="hidden text-xs text-emerald-700 font-semibold text-center leading-relaxed"></p>

      <div class="border-t border-slate-200 pt-4 space-y-1.5 text-center">
        <p class="text-[10px] text-slate-500 leading-relaxed flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-lock text-emerald-600"></i>
          Sesión protegida por Firebase Authentication
        </p>
        <p class="text-[11px] text-slate-500 leading-relaxed">
          ¿No tienes cuenta?
          <button type="button" id="authSignup" class="font-semibold text-blue-700 hover:underline">Crear cuenta</button>
        </p>
        <p class="text-[11px] text-slate-500 leading-relaxed">
          ¿No puedes entrar? Contacta al administrador de la suite.
        </p>
      </div>
    </div>
  `),document.body.appendChild(n),document.documentElement.classList.add("auth-pending");const a=document.getElementById("authForm"),o=document.getElementById("authEmail"),r=document.getElementById("authPassword"),l=document.getElementById("authError"),i=document.getElementById("authInfo"),m=document.getElementById("authSubmit"),d=document.getElementById("authSubmitLabel"),f=document.getElementById("authToggle"),s=document.getElementById("authReset");e&&(l.textContent=e,l.classList.remove("hidden"));const c=p=>{F=p,i&&i.classList.add("hidden"),l.textContent=p,l.classList.remove("hidden")},u=p=>{F="",l.classList.add("hidden"),i&&(i.textContent=p,i.classList.remove("hidden"))};f.addEventListener("click",()=>{const p=r.type==="text";r.type=p?"password":"text",f.innerHTML=p?'<i class="fa-regular fa-eye"></i>':'<i class="fa-regular fa-eye-slash"></i>',r.focus()}),s&&s.addEventListener("click",async()=>{const p=o.value.trim();if(!p){c("Ingresa tu correo para enviarte el enlace de contraseña."),o.focus();return}const x=s.textContent;s.disabled=!0,s.textContent="Enviando enlace…";try{await ct(w,p),u(`Te enviamos un correo a ${p} para crear o restablecer tu contraseña. Revisa tu bandeja de entrada y la carpeta de spam.`)}catch(h){console.error("Error enviando enlace de contraseña:",h);const b=String(h&&h.code||"");b==="auth/user-not-found"?u(`Si el correo ${p} está registrado, recibirás un enlace para crear o restablecer tu contraseña.`):c(b==="auth/invalid-email"?"El correo ingresado no es válido.":b==="auth/too-many-requests"?"Demasiados intentos. Espera unos minutos e intenta nuevamente.":b==="auth/network-request-failed"?"Sin conexión con Firebase. Revisa tu red e intenta nuevamente.":"No fue posible enviar el enlace. Intenta nuevamente.")}finally{s.disabled=!1,s.textContent=x}});const g=document.getElementById("authSignup");g&&g.addEventListener("click",()=>Et()),a.addEventListener("submit",async p=>{if(p.preventDefault(),l.classList.add("hidden"),i&&i.classList.add("hidden"),!o.value.trim()||!r.value){c("Ingresa tu correo y clave."),(o.value.trim()?r:o).focus();return}m.disabled=!0,d.textContent="Validando…";try{await dt(w,o.value.trim(),r.value),d.textContent="Cargando perfil…"}catch(x){console.error("Error de autenticación:",x),c(vt(x)),r.value="",m.disabled=!1,d.textContent="Ingresar",r.focus()}}),(o.value.trim()?r:o).focus()}function Et(){const e=document.getElementById("authGate");e&&e.remove();const t=document.createElement("div");t.id="authGate",t.className="fixed inset-0 z-[9999] overflow-y-auto bg-[#071A33]",t.innerHTML=ee(`
    <div class="rounded-2xl border border-slate-200/80 border-t-4 border-t-blue-600 bg-white/90 backdrop-blur-xl p-6 sm:p-8 shadow-[0_30px_80px_-20px_rgba(2,6,23,0.65)] space-y-5">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 shrink-0 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 text-lg">
          <i class="fa-solid fa-user-plus"></i>
        </div>
        <div>
          <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-blue-700">Solicitud de acceso</p>
          <h1 class="text-lg font-extrabold leading-tight text-slate-900">Crear cuenta</h1>
        </div>
      </div>

      <p class="text-xs leading-relaxed text-slate-500">
        Usa tu correo corporativo <strong class="text-slate-700">@ndtcpf.cl</strong>. Un administrador
        revisará tu solicitud y asignará tu rol antes de habilitar el acceso.
      </p>

      <form id="signupForm" class="space-y-3.5" autocomplete="on" novalidate>
        <div>
          <label for="signupName" class="block text-xs font-semibold text-slate-700 mb-1">Nombre completo</label>
          <div class="relative">
            <i class="fa-regular fa-user absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input id="signupName" type="text" required autocomplete="name"
              class="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="Nombre y apellido" />
          </div>
        </div>

        <div>
          <label for="signupEmail" class="block text-xs font-semibold text-slate-700 mb-1">Correo corporativo</label>
          <div class="relative">
            <i class="fa-regular fa-envelope absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input id="signupEmail" type="email" required autocomplete="username"
              class="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              placeholder="nombre@ndtcpf.cl" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="signupPassword" class="block text-xs font-semibold text-slate-700 mb-1">Contraseña</label>
            <div class="relative">
              <i class="fa-solid fa-key absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
              <input id="signupPassword" type="password" required minlength="6" autocomplete="new-password"
                class="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                placeholder="Mínimo 6" />
            </div>
          </div>
          <div>
            <label for="signupConfirm" class="block text-xs font-semibold text-slate-700 mb-1">Confirmar</label>
            <div class="relative">
              <i class="fa-solid fa-check absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
              <input id="signupConfirm" type="password" required minlength="6" autocomplete="new-password"
                class="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                placeholder="Repite la clave" />
            </div>
          </div>
        </div>

        <p id="signupError" class="hidden text-xs text-rose-600 font-semibold"></p>

        <button type="submit" id="signupSubmit"
          class="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition shadow-lg shadow-blue-600/25 disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2">
          <i class="fa-solid fa-paper-plane text-xs"></i>
          <span id="signupSubmitLabel">Enviar solicitud</span>
        </button>
      </form>

      <p class="text-center text-[11px] text-slate-400">
        ¿Ya tienes cuenta?
        <button type="button" id="signupBack" class="font-semibold text-blue-700 hover:underline">Inicia sesión</button>
      </p>

      <p class="border-t border-slate-200 pt-3 text-[10px] text-slate-400 text-center leading-relaxed">
        Recibirás un correo para verificar tu dirección. La cuenta queda pendiente hasta la aprobación de un administrador.
      </p>
    </div>
  `),document.body.appendChild(t),document.documentElement.classList.add("auth-pending");const n=document.getElementById("signupForm"),a=document.getElementById("signupName"),o=document.getElementById("signupEmail"),r=document.getElementById("signupPassword"),l=document.getElementById("signupConfirm"),i=document.getElementById("signupError"),m=document.getElementById("signupSubmit"),d=document.getElementById("signupSubmitLabel"),f=document.getElementById("signupBack"),s=c=>{i.textContent=c,i.classList.remove("hidden")};f.addEventListener("click",()=>Ue()),n.addEventListener("submit",async c=>{c.preventDefault(),i.classList.add("hidden");const u=a.value.trim(),g=o.value.trim().toLowerCase(),p=r.value,x=l.value;if(!u){s("Ingresa tu nombre completo."),a.focus();return}if(!/^[^@\s]+@ndtcpf\.cl$/i.test(g)){s("Debes usar un correo corporativo terminado en @ndtcpf.cl."),o.focus();return}if(p.length<6){s("La contraseña debe tener al menos 6 caracteres."),r.focus();return}if(p!==x){s("Las contraseñas no coinciden."),l.focus();return}m.disabled=!0,d.textContent="Creando cuenta…",D=!0;let h;try{h=await ut(w,g,p)}catch(b){D=!1,m.disabled=!1,d.textContent="Enviar solicitud",console.error("Error creando cuenta:",b),s(kt(b));return}try{await mt(h.user,{displayName:u});const b={nombre:u,email:g,estado:"pendiente",emailVerified:!1,creadoEn:Date.now()};await J(L(S,`solicitudes/${h.user.uid}`),b);try{await Re(h.user)}catch(v){console.warn("No se pudo enviar la verificación de correo:",v)}D=!1,he(h.user,b)}catch(b){D=!1,console.error("Error registrando solicitud:",b);let v=!1;try{await pt(h.user),v=!0}catch(I){console.warn("No se pudo eliminar la cuenta recién creada:",I)}if(N=v?"No se pudo registrar la solicitud. La cuenta no quedó creada; inténtalo nuevamente.":"La cuenta se creó, pero no se pudo registrar la solicitud. Contacta al administrador.",!v)try{await M(w)}catch{}qe()}}),a.focus()}function kt(e){const t=String(e&&e.code||"");return t==="auth/email-already-in-use"?"Ese correo ya tiene una cuenta. Inicia sesión o usa “Restablecer contraseña”.":t==="auth/weak-password"?"La contraseña debe tener al menos 6 caracteres.":t==="auth/invalid-email"?"El correo ingresado no es válido.":t==="auth/operation-not-allowed"?"El registro con correo no está habilitado. Contacta al administrador.":t==="auth/too-many-requests"?"Demasiados intentos. Espera unos minutos e intenta nuevamente.":t==="auth/network-request-failed"?"Sin conexión con Firebase. Revisa tu red e intenta nuevamente.":"No fue posible crear la solicitud. Intenta nuevamente."}function he(e,t){const n=document.getElementById("authGate");n&&n.remove();const a=t&&t.estado?t.estado:"pendiente",o=a==="rechazado",r=a==="aprobado",l=!!e.emailVerified,i=o?"Solicitud rechazada":r?"Solicitud aprobada":"Solicitud en revisión",m=o?"Tu solicitud de acceso fue rechazada. Contacta al administrador para más información.":r?"Tu solicitud fue aprobada. Pulsa “Actualizar estado” para cargar tu perfil y acceder.":"Tu cuenta fue creada. Un administrador debe aprobarla y asignarte un rol antes de habilitar el acceso.",d=o?'<span class="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">Rechazada</span>':r?'<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">Aprobada</span>':'<span class="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">Pendiente</span>',f=o?"":l?'<div class="flex items-center gap-1.5 text-emerald-700"><i class="fa-solid fa-circle-check text-[10px]"></i> Correo verificado</div>':'<div class="flex items-center gap-1.5 text-amber-700"><i class="fa-solid fa-triangle-exclamation text-[10px]"></i> Correo pendiente de verificación</div>',s=!o&&!l?'<button type="button" id="pendingResend" class="w-full py-2 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 transition"><i class="fa-solid fa-envelope-circle-check mr-1"></i> Reenviar verificación</button>':"",c=document.createElement("div");c.id="authGate",c.className="fixed inset-0 z-[9999] overflow-y-auto bg-[#071A33]",c.innerHTML=ee(`
    <div class="rounded-2xl border border-slate-200/80 border-t-4 ${o?"border-t-rose-500":r?"border-t-emerald-500":"border-t-blue-600"} bg-white p-6 sm:p-8 shadow-[0_30px_80px_-20px_rgba(2,6,23,0.65)] space-y-5 text-center">
      <div class="mx-auto w-12 h-12 rounded-full ${o?"bg-rose-50 text-rose-600 border-rose-200":r?"bg-emerald-50 text-emerald-600 border-emerald-200":"bg-blue-50 text-blue-700 border-blue-200"} border flex items-center justify-center text-lg">
        <i class="fa-solid ${o?"fa-ban":r?"fa-circle-check":"fa-hourglass-half"}"></i>
      </div>

      <div>
        <p class="text-[10px] font-bold uppercase tracking-[0.18em] ${o?"text-rose-600":r?"text-emerald-700":"text-blue-700"}">Solicitud de acceso</p>
        <h1 class="text-lg font-extrabold leading-tight text-slate-900 mt-1">${i}</h1>
      </div>

      <p class="text-xs leading-relaxed text-slate-500">${m}</p>

      <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-left text-[11px] text-slate-600 space-y-1.5">
        <div class="flex items-center justify-between gap-3">
          <span class="text-slate-400">Nombre</span>
          <span class="font-semibold text-slate-700">${Ae(t.nombre||"—")}</span>
        </div>
        <div class="flex items-center justify-between gap-3">
          <span class="text-slate-400">Correo</span>
          <span class="font-semibold text-slate-700">${Ae(t.email||e.email||"—")}</span>
        </div>
        <div class="flex items-center justify-between gap-3">
          <span class="text-slate-400">Estado</span>
          ${d}
        </div>
        ${f}
      </div>

      <p id="pendingInfo" class="hidden text-[11px] font-semibold text-emerald-700 leading-relaxed"></p>

      <div class="space-y-2">
        ${o?"":'<button type="button" id="pendingRefresh" class="w-full py-2.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition shadow-lg shadow-blue-600/20 disabled:opacity-60"><i class="fa-solid fa-rotate mr-1"></i> Actualizar estado</button>'}
        ${s}
        <button type="button" id="pendingLogout" class="w-full py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-500 border border-slate-200 transition"><i class="fa-solid fa-arrow-right-from-bracket mr-1"></i> Cerrar sesión</button>
      </div>

      <p class="border-t border-slate-200 pt-3 text-[11px] text-slate-500 leading-relaxed">
        Cuando el administrador apruebe tu solicitud, pulsa “Actualizar estado” o recarga la página.
      </p>
    </div>
  `),document.body.appendChild(c),document.documentElement.classList.add("auth-pending");const u=document.getElementById("pendingInfo"),g=document.getElementById("pendingRefresh"),p=document.getElementById("pendingResend"),x=document.getElementById("pendingLogout"),h=b=>{u&&(u.textContent=b,u.classList.remove("hidden"))};x.addEventListener("click",async()=>{try{await M(w)}catch(b){console.error(b)}}),p&&p.addEventListener("click",async()=>{p.disabled=!0;try{await Re(e),h("Correo de verificación reenviado. Revisa tu bandeja y la carpeta de spam.")}catch(b){console.error("Error reenviando verificación:",b),h("No se pudo reenviar el correo. Intenta nuevamente en unos minutos.")}finally{p.disabled=!1}}),g&&g.addEventListener("click",async()=>{g.disabled=!0;const b=g.innerHTML;g.innerHTML='<i class="fa-solid fa-spinner fa-spin mr-1"></i> Actualizando…';try{if(await e.reload(),e.emailVerified&&!t.emailVerified)try{await J(L(S,`solicitudes/${e.uid}/emailVerified`),!0),t.emailVerified=!0}catch(re){console.warn("No se pudo actualizar emailVerified:",re)}const I=(await R(L(S,`solicitudes/${e.uid}`))).val();if(!I){N="Tu solicitud ya no existe. Contacta al administrador.",await M(w);return}if(I.estado==="aprobado"){const[re,it]=await Promise.all([R(L(S,`usuarios/${e.uid}`)),R(L(S,`roles/${e.uid}`))]);if(re.exists()&&it.exists()){await me(e);return}h("Tu solicitud está aprobada, pero el administrador aún debe completar tu perfil y rol. Vuelve a intentar en unos minutos."),g.disabled=!1,g.innerHTML=b;return}he(e,I)}catch(v){console.error("Error actualizando estado:",v),h("No se pudo actualizar el estado. Intenta nuevamente."),g.disabled=!1,g.innerHTML=b}})}function St(){return document.querySelector('a[href="./index.html"]')}function Lt(){if(At(),!y)return;const{user:e,profile:t,role:n}=y,a=`${t.nombre||e.email||"Usuario"} · ${De(n)}`,o=document.createElement("span");o.id="authUserChip",o.className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 shadow-sm",o.title=e.email||"",o.innerHTML='<span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>';const r=document.createElement("span");r.textContent=a,o.appendChild(r);const l=document.createElement("button");l.id="authLogout",l.type="button",l.title="Cerrar sesión",l.innerHTML='<i class="fa-solid fa-right-from-bracket"></i><span>Salir</span>',l.addEventListener("click",async()=>{if(window.MonconUI?await window.MonconUI.confirm({title:"Cerrar sesión",message:"Se cerrará la sesión en este navegador.",confirmText:"Cerrar sesión",tone:"danger",icon:"fa-right-from-bracket"}):confirm("¿Cerrar la sesión en este navegador?"))try{await M(w),window.location.replace("./index.html")}catch(s){console.error("Error al cerrar sesión:",s)}});const i=document.getElementById("authAccessSlot");if(i){l.className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-rose-600 transition",i.appendChild(l);return}const m=St();if(m&&m.parentElement&&!be()){const f=document.querySelector("header .moncon-nav-actions");l.className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-rose-600 transition",f?(m.parentElement.style.display="none",f.appendChild(l)):m.parentElement.appendChild(l);return}const d=document.createElement("div");d.id="authFixedAccess",d.className="fixed bottom-4 right-4 z-[9998] flex items-center gap-2 rounded-xl bg-white/95 border border-slate-200 shadow-xl px-3 py-2 backdrop-blur",l.className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-rose-600 transition",d.appendChild(o),d.appendChild(l),document.body.appendChild(d)}function At(){var e,t,n;(e=document.getElementById("authUserChip"))==null||e.remove(),(t=document.getElementById("authLogout"))==null||t.remove(),(n=document.getElementById("authFixedAccess"))==null||n.remove()}function xe(){const e=y&&y.role;document.querySelectorAll("[data-roles]").forEach(t=>{const n=String(t.getAttribute("data-roles")||"").split(",").map(r=>r.trim()).filter(Boolean),a=!!e&&n.includes(e);t.matches("input, select, textarea")?(t.disabled=!a,t.classList.toggle("opacity-50",!a),t.classList.toggle("cursor-not-allowed",!a)):(t.classList.toggle("hidden",!a),t.style.display=a?"":"none",t.setAttribute("aria-hidden",a?"false":"true"))})}function Ct(){se&&clearTimeout(se),se=setTimeout(xe,120)}function Tt(e){for(let t=0;t<e.length;t++){const n=e[t].addedNodes;for(let a=0;a<n.length;a++){const o=n[a];if(o.nodeType===1&&(o.hasAttribute&&o.hasAttribute("data-roles")||o.querySelector&&o.querySelector("[data-roles]")))return!0}}return!1}function It(){ie||(ie=new MutationObserver(e=>{Tt(e)&&Ct()}),ie.observe(document.body,{childList:!0,subtree:!0}))}function je(){return{get user(){return y&&y.user||null},get profile(){return y&&y.profile||null},get role(){return y&&y.role||null},get label(){return De(y&&y.role)},can(e){if(!y)return!1;const t=bt[y.role]||[];return t.includes("*")||t.includes(e)},applyGuards:xe,logout(){return M(w)}}}async function me(e){const[t,n]=await Promise.all([R(L(S,`usuarios/${e.uid}`)),R(L(S,`roles/${e.uid}`))]),a=t.val(),o=(n.val()||{}).rol;if(!a||!o){const l=(await R(L(S,`solicitudes/${e.uid}`))).val();if(l){if(e.emailVerified&&!l.emailVerified){l.emailVerified=!0;try{await J(L(S,`solicitudes/${e.uid}/emailVerified`),!0)}catch(i){console.warn("No se pudo sincronizar emailVerified:",i)}}He(),he(e,l);return}N="Tu cuenta no tiene perfil o rol asignado. Contacta al administrador.",await M(w);return}if(a.activo!==!0){N="Tu cuenta no está activa. Contacta al administrador.",await M(w);return}O(e,a,o)}function O(e,t,n){if(y={user:e,profile:t,role:n},window.MonconAuth=je(),F="",N="",ht(e,t,n),be())try{const o=sessionStorage.getItem("moncon_auth_next");if(o&&/^\.?\/?[a-zA-Z0-9_\-\/.?=&%]+$/.test(o)&&!/(?:^|\/)index\.html(?:$|\?)/.test(o)){sessionStorage.removeItem("moncon_auth_next"),window.location.replace(o);return}}catch{}yt(),document.documentElement.classList.remove("auth-pending"),Lt(),xe(),It();const a=de!==e.uid||ue!==n;de=e.uid,ue=n,a&&document.dispatchEvent(new CustomEvent("moncon-auth-ready",{detail:{role:n,profile:t,user:{uid:e.uid,email:e.email}}}))}function qe(){y=null,de=null,ue=null,He(),window.MonconAuth=je();const e=N;if(N="",be()){Ue(e);return}try{const n=window.location.pathname+window.location.search;n&&!/(?:^|\/)index\.html(?:$|\?)/.test(n)&&sessionStorage.setItem("moncon_auth_next",n)}catch{}const t=e?`?auth_error=${encodeURIComponent(e)}`:"";window.location.replace(`./index.html${t}`)}function Ce(){try{localStorage.removeItem("moncon_auth_v2")}catch{}const e=xt();e?O({uid:e.uid,email:e.email,displayName:e.displayName},e.profile,e.role):wt(),st(w,lt).catch(t=>{console.warn("No se pudo fijar la persistencia de sesión:",t)}),Fe(w,async t=>{if(!D){if(!t){qe();return}if(!navigator.onLine){const n=Le(t.uid);if(n&&n.profile&&n.profile.activo===!0){O(t,n.profile,n.role),le||(le=!0,window.addEventListener("online",()=>{le=!1,w.currentUser&&me(w.currentUser).catch(()=>{})},{once:!0}));return}}try{await me(t)}catch(n){console.error("Error cargando perfil/rol:",n);const a=/permission/i.test(String(n&&n.message||""));if(!a){const o=Le(t.uid);if(o&&o.profile&&o.profile.activo===!0){O(t,o.profile,o.role);return}}N=a?"No se pudo leer tu perfil por permisos de Firebase. Contacta al administrador.":"No fue posible cargar tu perfil. Intenta nuevamente.";try{await M(w)}catch{}}}})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Ce):Ce();const Te="moncon-ui-style",Mt=4,Oe="moncon_theme",Nt="moncon-theme-change",Ie={success:{icon:"fa-circle-check",accent:"bg-emerald-500",tile:"bg-emerald-50 text-emerald-600 border-emerald-200",title:"Listo"},info:{icon:"fa-circle-info",accent:"bg-blue-600",tile:"bg-blue-50 text-blue-700 border-blue-200",title:"Información"},warning:{icon:"fa-triangle-exclamation",accent:"bg-amber-500",tile:"bg-amber-50 text-amber-700 border-amber-200",title:"Atención"},error:{icon:"fa-circle-exclamation",accent:"bg-rose-500",tile:"bg-rose-50 text-rose-600 border-rose-200",title:"Error"}},$t={success:3600,info:4200,warning:6e3,error:7e3};function ze(){if(document.getElementById(Te))return;const e=document.createElement("style");e.id=Te,e.textContent=`
    @keyframes ui-toast-in { from { opacity: 0; transform: translateX(16px) scale(0.98); } to { opacity: 1; transform: none; } }
    @keyframes ui-toast-out { to { opacity: 0; transform: translateX(16px) scale(0.98); } }
    @keyframes ui-fade-in { from { opacity: 0; } to { opacity: 1; } }
    @keyframes ui-fade-out { to { opacity: 0; } }
    @keyframes ui-pop-in { from { opacity: 0; transform: translateY(10px) scale(0.97); } to { opacity: 1; transform: none; } }
    @keyframes ui-pop-out { to { opacity: 0; transform: translateY(6px) scale(0.98); } }
    @keyframes ui-progress { from { transform: scaleX(1); } to { transform: scaleX(0); } }
    @keyframes ui-shake { 0%, 100% { transform: none; } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
    .ui-toast-in { animation: ui-toast-in 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
    .ui-toast-out { animation: ui-toast-out 0.2s ease-in both; }
    .ui-fade-in { animation: ui-fade-in 0.18s ease-out both; }
    .ui-fade-out { animation: ui-fade-out 0.16s ease-in both; }
    .ui-pop-in { animation: ui-pop-in 0.24s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
    .ui-pop-out { animation: ui-pop-out 0.16s ease-in both; }
    .ui-progress { transform-origin: left center; animation: ui-progress linear both; }
    .ui-shake { animation: ui-shake 0.32s ease-in-out; }
    @media (prefers-reduced-motion: reduce) {
      .ui-toast-in, .ui-toast-out, .ui-fade-in, .ui-fade-out, .ui-pop-in, .ui-pop-out, .ui-shake { animation-duration: 1ms; }
      .ui-progress { animation: none; }
    }

    /* Restricción infalible para logos de cabecera */
    header img, .glass-header img, img[src*="logo-cpf"] { max-height: 44px !important; width: auto !important; object-fit: contain !important; }
    .moncon-topnav { display: flex !important; flex-wrap: wrap !important; align-items: center !important; justify-content: space-between !important; gap: 0.5rem 1rem !important; width: 100% !important; order: -1 !important; padding-bottom: 0.6rem !important; margin-bottom: 0.35rem !important; border-bottom: 1px solid rgba(255, 255, 255, 0.12) !important; }
    .moncon-nav-brand { display: flex !important; align-items: center !important; gap: 0.6rem !important; min-width: 0 !important; margin-right: auto !important; }
    .moncon-nav-brand img { max-height: 28px !important; height: 28px !important; width: auto !important; flex: 0 0 auto !important; object-fit: contain !important; padding: 0.15rem !important; border-radius: 0.375rem !important; background: #FFFFFF !important; }
    .moncon-nav-brand span { color: #F8FAFC !important; font-size: 0.8125rem !important; font-weight: 800 !important; letter-spacing: 0.04em !important; white-space: nowrap !important; }
    .moncon-nav-brand small { color: #94A3B8 !important; font-size: 0.6875rem !important; white-space: nowrap !important; }
    .moncon-nav-controls { display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 0.5rem 0.75rem !important; }
    .moncon-nav-links { display: flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 0.35rem !important; }
    .moncon-nav-link { display: inline-flex !important; align-items: center !important; gap: 0.4rem !important; padding: 0.3rem 0.65rem !important; border: 1px solid rgba(255, 255, 255, 0.15) !important; border-radius: 0.5rem !important; color: #F8FAFC !important; background: rgba(255, 255, 255, 0.08) !important; font-size: 0.72rem !important; font-weight: 600 !important; text-decoration: none !important; transition: all 0.15s ease !important; }
    .moncon-nav-link i { color: #7DD3FC !important; font-size: 0.75rem !important; }
    .moncon-nav-link:hover { color: #FFFFFF !important; background: rgba(255, 255, 255, 0.18) !important; border-color: rgba(255, 255, 255, 0.35) !important; }
    .moncon-nav-link.is-active { color: #FFFFFF !important; background: #0284C7 !important; border-color: #38BDF8 !important; font-weight: 700 !important; box-shadow: 0 0 14px rgba(2, 132, 199, 0.45) !important; }
    .moncon-nav-link.is-active i { color: #FFFFFF !important; }
    .moncon-nav-actions, #themeToggleSlot { display: flex !important; align-items: center !important; gap: 0.35rem !important; }
    #themeToggle { display: inline-flex !important; align-items: center !important; gap: 0.4rem !important; padding: 0.3rem 0.75rem !important; border-radius: 9999px !important; border: 1px solid rgba(255, 255, 255, 0.18) !important; background: rgba(255, 255, 255, 0.10) !important; color: #F8FAFC !important; font-size: 0.6875rem !important; font-weight: 600 !important; cursor: pointer !important; transition: all 0.15s ease !important; white-space: nowrap !important; }
    #themeToggle:hover { background: rgba(255, 255, 255, 0.20) !important; border-color: rgba(255, 255, 255, 0.35) !important; color: #FFFFFF !important; }

    /* Avisos (toast) y confirmación en Modo Sala de Control: siguen los tokens del tema.
       Solo aplican con data-theme="dark"; el Modo Terreno conserva su estilo original. */
    html[data-theme="dark"] [data-ui-toast] { background-color: var(--mp-surface); border-color: var(--mp-border); box-shadow: 0 18px 40px -18px rgba(0, 0, 0, 0.65); }
    html[data-theme="dark"] [data-ui-toast] p { color: var(--mp-text); }
    html[data-theme="dark"] [data-ui-toast] p.uppercase { color: var(--mp-text-muted); }
    html[data-theme="dark"] [data-ui-toast] > button { color: var(--mp-text-muted); }
    html[data-theme="dark"] [data-ui-toast] > button:hover { color: var(--mp-text); background-color: var(--mp-surface-2); }
    html[data-theme="dark"] [data-ui-toast-tone="success"] .bg-emerald-500 { background-color: var(--status-ok); }
    html[data-theme="dark"] [data-ui-toast-tone="info"] .bg-blue-600 { background-color: var(--status-info); }
    html[data-theme="dark"] [data-ui-toast-tone="warning"] .bg-amber-500 { background-color: var(--status-warn); }
    html[data-theme="dark"] [data-ui-toast-tone="error"] .bg-rose-500 { background-color: var(--status-crit); }
    html[data-theme="dark"] [data-ui-toast-tone="success"] .bg-emerald-50 { background-color: var(--status-ok-bg); border-color: var(--status-ok-border); }
    html[data-theme="dark"] [data-ui-toast-tone="success"] .text-emerald-600 { color: var(--status-ok); }
    html[data-theme="dark"] [data-ui-toast-tone="info"] .bg-blue-50 { background-color: var(--status-info-bg); border-color: var(--status-info-border); }
    html[data-theme="dark"] [data-ui-toast-tone="info"] .text-blue-700 { color: var(--status-info); }
    html[data-theme="dark"] [data-ui-toast-tone="warning"] .bg-amber-50 { background-color: var(--status-warn-bg); border-color: var(--status-warn-border); }
    html[data-theme="dark"] [data-ui-toast-tone="warning"] .text-amber-700 { color: var(--status-warn); }
    html[data-theme="dark"] [data-ui-toast-tone="error"] .bg-rose-50 { background-color: var(--status-crit-bg); border-color: var(--status-crit-border); }
    html[data-theme="dark"] [data-ui-toast-tone="error"] .text-rose-600 { color: var(--status-crit); }
    html[data-theme="dark"] [data-ui-dialog] { background-color: var(--mp-surface); border-color: var(--mp-border); box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.85); }
    html[data-theme="dark"] [data-ui-dialog] h2 { color: var(--mp-text); }
    html[data-theme="dark"] [data-ui-dialog] [data-ui-message] { color: var(--mp-text-muted); }
    html[data-theme="dark"] [data-ui-dialog] [data-ui-cancel] { background-color: var(--mp-surface); border-color: var(--mp-border); color: var(--mp-text-muted); }
    html[data-theme="dark"] [data-ui-dialog] [data-ui-cancel]:hover { background-color: var(--mp-surface-2); color: var(--mp-text); }
    html[data-theme="dark"] [data-ui-dialog] .border-t-blue-600 { border-top-color: var(--status-info); }
    html[data-theme="dark"] [data-ui-dialog] .border-t-rose-500 { border-top-color: var(--status-crit); }
    html[data-theme="dark"] [data-ui-dialog] .text-blue-700 { color: var(--status-info); }
    html[data-theme="dark"] [data-ui-dialog] .text-rose-600 { color: var(--status-crit); }
    html[data-theme="dark"] [data-ui-dialog] .bg-blue-50 { background-color: var(--status-info-bg); border-color: var(--status-info-border); }
    html[data-theme="dark"] [data-ui-dialog] .bg-rose-50 { background-color: var(--status-crit-bg); border-color: var(--status-crit-border); }
    html[data-theme="dark"] [data-ui-dialog] [data-ui-confirm].bg-blue-600,
    html[data-theme="dark"] [data-ui-dialog] [data-ui-confirm].bg-blue-600:hover { background-color: var(--status-info); color: #FFFFFF; }
    html[data-theme="dark"] [data-ui-dialog] [data-ui-confirm].bg-rose-600,
    html[data-theme="dark"] [data-ui-dialog] [data-ui-confirm].bg-rose-600:hover { background-color: var(--status-crit); color: #FFFFFF; }
  `,document.head.appendChild(e)}function _t(){let e=document.getElementById("monconToasts");return e||(e=document.createElement("div"),e.id="monconToasts",e.setAttribute("aria-live","polite"),e.className="fixed bottom-5 right-5 z-[10000] flex flex-col-reverse gap-2.5 w-[min(380px,calc(100vw-2.5rem))] pointer-events-none",document.body.appendChild(e)),e}function ce(e){!e||e.dataset.closing||(e.dataset.closing="1",e.classList.remove("ui-toast-in"),e.classList.add("ui-toast-out"),setTimeout(()=>e.remove(),200))}function H(e,t={}){ze();const n=Ie[t.type]?t.type:"info",a=Ie[n],o=Number(t.duration)||$t[n],r=_t(),l=r.querySelectorAll("[data-ui-toast]:not([data-closing])");l.length>=Mt&&ce(l[0]);const i=document.createElement("div");i.dataset.uiToast="1",i.dataset.uiToastTone=n,i.setAttribute("role",n==="error"?"alert":"status"),i.className="pointer-events-auto relative overflow-hidden rounded-xl bg-white border border-slate-200 shadow-[0_18px_40px_-18px_rgba(15,23,42,0.35)] pl-4 pr-3 py-3 flex items-start gap-3 ui-toast-in";const m=document.createElement("span");m.className=`absolute left-0 top-0 bottom-0 w-1 ${a.accent}`;const d=document.createElement("span");d.className=`mt-0.5 w-8 h-8 shrink-0 rounded-lg border flex items-center justify-center text-xs ${a.tile}`,d.innerHTML=`<i class="fa-solid ${a.icon}"></i>`;const f=document.createElement("div");f.className="min-w-0 flex-1";const s=document.createElement("p");s.className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500",s.textContent=t.title||a.title;const c=document.createElement("p");c.className="text-xs font-semibold text-slate-800 leading-relaxed whitespace-pre-line break-words mt-0.5",c.textContent=String(e??""),f.append(s,c);const u=document.createElement("button");u.type="button",u.setAttribute("aria-label","Cerrar aviso"),u.className="shrink-0 -mt-0.5 w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition flex items-center justify-center",u.innerHTML='<i class="fa-solid fa-xmark text-[10px]"></i>',u.addEventListener("click",()=>ce(i));const g=document.createElement("span");return g.className=`absolute left-0 right-0 bottom-0 h-0.5 ${a.accent} opacity-60 ui-progress`,g.style.animationDuration=`${o}ms`,i.append(m,d,f,u,g),i.addEventListener("mouseenter",()=>{g.style.animationPlayState="paused"}),i.addEventListener("mouseleave",()=>{g.style.animationPlayState="running"}),g.addEventListener("animationend",()=>ce(i)),r.appendChild(i),i}let B=null;function Bt(e={}){ze(),B&&B.resolve(!1);const t=e.tone==="danger",n=t?"border-t-rose-500":"border-t-blue-600",a=t?"bg-rose-50 text-rose-600 border-rose-200":"bg-blue-50 text-blue-700 border-blue-200",o=e.icon||(t?"fa-trash-can":"fa-circle-question"),r=t?"bg-rose-600 hover:bg-rose-500 shadow-rose-600/20":"bg-blue-600 hover:bg-blue-500 shadow-blue-600/20";return new Promise(l=>{const i=document.createElement("div");i.dataset.uiDialog="1",i.className="fixed inset-0 z-[10001] bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4 ui-fade-in",i.innerHTML=`
      <div role="dialog" aria-modal="true" aria-labelledby="uiDialogTitle" class="w-full max-w-md rounded-2xl bg-white border border-slate-200 border-t-4 ${n} shadow-[0_30px_80px_-20px_rgba(2,6,23,0.55)] p-6 ui-pop-in">
        <div class="flex items-start gap-3.5">
          <div class="w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center text-lg ${a}">
            <i class="fa-solid ${o}"></i>
          </div>
          <div class="min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-[0.18em] ${t?"text-rose-600":"text-blue-700"}">Confirmación</p>
            <h2 id="uiDialogTitle" class="text-base font-extrabold text-slate-900 leading-tight mt-0.5"></h2>
            <p class="text-xs text-slate-600 leading-relaxed mt-2 whitespace-pre-line" data-ui-message></p>
          </div>
        </div>
        <div class="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" data-ui-cancel class="px-4 py-2.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition">
            ${A(e.cancelText||"Cancelar")}
          </button>
          <button type="button" data-ui-confirm class="px-4 py-2.5 rounded-lg text-xs font-bold text-white shadow-lg transition ${r}">
            <i class="fa-solid ${t?"fa-trash-can":"fa-check"} mr-1"></i>${A(e.confirmText||"Confirmar")}
          </button>
        </div>
      </div>
    `,i.querySelector("#uiDialogTitle").textContent=e.title||"¿Confirmar acción?",i.querySelector("[data-ui-message]").textContent=e.message||"";const m=i.firstElementChild,d=i.querySelector("[data-ui-cancel]"),f=i.querySelector("[data-ui-confirm]"),s=u=>{!B||B.overlay!==i||(B=null,document.removeEventListener("keydown",c,!0),m.classList.remove("ui-pop-in"),m.classList.add("ui-pop-out"),i.classList.remove("ui-fade-in"),i.classList.add("ui-fade-out"),setTimeout(()=>i.remove(),160),l(u))},c=u=>{if(u.key==="Escape"&&(u.preventDefault(),s(!1)),u.key==="Enter"&&document.activeElement===f&&(u.preventDefault(),s(!0)),u.key==="Tab"){const g=[d,f],p=g.indexOf(document.activeElement);u.preventDefault(),g[(p+(u.shiftKey?-1:1)+g.length)%g.length].focus()}};i.addEventListener("click",u=>{u.target===i&&(m.classList.add("ui-shake"),setTimeout(()=>m.classList.remove("ui-shake"),340))}),d.addEventListener("click",()=>s(!1)),f.addEventListener("click",()=>s(!0)),document.addEventListener("keydown",c,!0),document.body.appendChild(i),B={overlay:i,resolve:s},(t?d:f).focus()})}function A(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}const K="monconTopNav";function Ge(){return((location.pathname||"").trim().replace(/\/+$/,"").split("/").filter(Boolean).pop()||"index.html").toLowerCase()}function Ve(e){try{return(new URL(e,location.href).pathname.split("/").filter(Boolean).pop()||"index.html").toLowerCase()}catch{return(String(e||"").split("?")[0].split("#")[0].replace(/\/+$/,"").split("/").filter(Boolean).pop()||"index.html").toLowerCase()}}function z(){const e=Ge();document.querySelectorAll(`#${K} [data-nav]`).forEach(n=>{const o=Ve(n.getAttribute("href"))===e;n.classList.toggle("is-active",o),o?n.setAttribute("aria-current","page"):n.removeAttribute("aria-current")})}function Ft(){const e=T.identidad,t=document.createElement("nav");t.id=K,t.className="moncon-topnav",t.setAttribute("aria-label",`${e.planta} · Navegación`);const n=document.createElement("div");n.className="moncon-nav-brand";const a=document.createElement("img");a.src=e.logo,a.alt=e.organizacion,a.style.cssText="max-height: 28px !important; height: 28px !important; width: auto !important; object-fit: contain !important; flex-shrink: 0 !important;";const o=document.createElement("span");o.textContent=e.planta;const r=document.createElement("small");r.textContent=e.subtitulo,n.append(a,o,r);const l=document.createElement("div");l.className="moncon-nav-controls";const i=document.createElement("div");i.className="moncon-nav-links",T.navegacion.forEach(s=>{const c=document.createElement("a");c.href=s.href,c.dataset.nav=s.id,c.className="moncon-nav-link",c.innerHTML=`<i class="fa-solid ${s.icono}" aria-hidden="true"></i><span>${A(s.etiqueta)}</span>`,Array.isArray(s.roles)&&s.roles.length&&c.setAttribute("data-roles",s.roles.join(",")),i.appendChild(c)});const m=document.createElement("div");m.className="moncon-nav-actions";const d=document.createElement("div");d.id="monconPresenceSlot",d.className="moncon-presence-slot";const f=document.createElement("div");return f.id="themeToggleSlot",f.className="flex items-center gap-1.5",m.append(d,f),l.append(m),t.append(n,l),t}function pe(){if(document.getElementById(K)){z(),Me();return}let e=document.querySelector("header.glass-header")||document.querySelector("header");e||(e=document.createElement("header"),e.className="glass-header sticky top-0 z-30 px-4 lg:px-8 py-3.5 mt-2",document.body.insertBefore(e,document.body.firstChild)),e.classList.add("moncon-header-unified");const t=e.querySelector(":scope > div")||e;t.querySelectorAll('img[src*="logo-cpf"]').forEach(n=>{if(n.closest(`#${K}`))return;const a=n.parentElement;a&&a!==t&&a.children.length===1?a.remove():n.remove()}),t.querySelectorAll("#themeToggleSlot").forEach(n=>n.remove()),t.insertBefore(Ft(),t.firstChild),Me(),z(),q(),document.addEventListener("moncon-auth-ready",()=>{z(),ve(),Z()})}function Rt(){const e=document.documentElement.getAttribute("data-theme");if(e==="dark"||e==="light")return e;let t=null;try{t=localStorage.getItem(Oe)}catch{}return t==="dark"||t==="light"?t:"light"}function te(){return document.documentElement.getAttribute("data-theme")==="dark"?"dark":"light"}function ve(){const e=document.querySelectorAll("#themeToggle, [data-theme-toggle]");if(!e.length)return;const t=te()==="dark",n=t?"Alternar a Modo Terreno (Claro)":"Alternar a Modo Sala (Oscuro)";e.forEach(a=>{a.setAttribute("aria-pressed",String(t)),a.title=n,a.setAttribute("aria-label",n),a.innerHTML=t?'<i class="fa-solid fa-sun text-amber-300" aria-hidden="true"></i><span>Modo Terreno</span>':'<i class="fa-solid fa-moon text-sky-200" aria-hidden="true"></i><span>Modo Sala</span>'})}function We(e){const t=e==="dark"?"dark":"light";document.documentElement.setAttribute("data-theme",t),ve(),document.dispatchEvent(new CustomEvent(Nt,{detail:{theme:t}}))}function Ye(e){const t=e==="dark"?"dark":"light";try{localStorage.setItem(Oe,t)}catch{}return te()!==t?We(t):ve(),t}function Pt(){return Ye(te()==="dark"?"light":"dark")}function Me(){const e=document.getElementById("themeToggle");e&&e.remove(),Dt()}const Ke="moncon_edit_mode_v1",Ht=/\b(guardar|eliminar|borrar|cerrar\s+semana|resolver|restablecer\s+clave|cargar\s+excel|importar\s+excel|guardar\s+cascada|guardar\s+criticidad|emitir\s+informe|restaurar|aprobar|rechazar)\b/i;function ye(){const e=String(window.MonconAuth&&window.MonconAuth.role||"").toLowerCase();return e==="administrador"||e==="analista"}function _(){if(!ye())return!1;try{return sessionStorage.getItem(Ke)==="1"}catch{return!1}}function ae(e=document){if(!e||!e.querySelectorAll)return;e.querySelectorAll('button, input[type="submit"], [data-write-action="1"]').forEach(n=>{if(n.id==="editModeToggle"||n.id==="themeToggle"||n.id==="tvToggle"||n.id==="mpFabDockToggle"||n.closest("#authGate")||n.closest("#monconConfirmBackdrop"))return;if(n.getAttribute("data-write-action")==="1"){n.setAttribute("data-moncon-write","1");return}const a=String(n.getAttribute("data-action")||"").toLowerCase();if(a==="delete"||a==="edit"||a==="download-today"){n.setAttribute("data-moncon-write","1");return}const o=String(n.textContent||n.value||"").trim();o&&Ht.test(o)&&n.setAttribute("data-moncon-write","1")})}function we(){const e=document.getElementById("editModeToggle"),t=_();if(document.documentElement.classList.toggle("moncon-readonly",!t),document.documentElement.dataset.editMode=t?"1":"0",!!e){if(!ye()){e.classList.add("hidden");return}e.classList.remove("hidden"),e.setAttribute("aria-pressed",String(t)),e.title=t?"Modo edición ACTIVO — haz clic para volver a Solo lectura":"Modo solo lectura (protección contra clics accidentales) — haz clic para habilitar edición",e.innerHTML=t?'<i class="fa-solid fa-pen-to-square text-amber-300"></i><span>Modo edición</span>':'<i class="fa-solid fa-lock text-slate-300"></i><span>Solo lectura</span>',e.className=t?"inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[11px] font-bold text-amber-200 transition shadow-sm cursor-pointer select-none":"inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-blue-100 transition shadow-sm cursor-pointer select-none"}}function Xe(e){if(e&&!ye())return H("Tu perfil es de solo lectura.",{type:"warning"}),!1;try{sessionStorage.setItem(Ke,e?"1":"0")}catch{}return ae(document),we(),document.dispatchEvent(new CustomEvent("moncon-edit-mode-change",{detail:{editMode:_()}})),H(_()?"Modo edición activado para esta pestaña.":"Modo solo lectura activado.",{type:_()?"warning":"info"}),_()}function Ze(){return Xe(!_())}function Dt(){const e=document.getElementById("themeToggleSlot");if(e){if(!document.getElementById("editModeToggle")){const t=document.createElement("button");t.id="editModeToggle",t.type="button",t.addEventListener("click",()=>Ze()),e.prepend(t)}ae(document),we()}}document.addEventListener("moncon-auth-ready",()=>{ae(document),we()});document.addEventListener("click",e=>{!document.documentElement.classList.contains("moncon-readonly")||!(e.target&&e.target.closest&&e.target.closest('[data-moncon-write="1"]'))||(e.preventDefault(),e.stopPropagation(),H('Modo solo lectura activo. Activa "Modo edición" en la barra superior para modificar datos.',{type:"warning"}))},!0);if(typeof MutationObserver<"u"){let e=null;const t=new MutationObserver(()=>{e||(e=setTimeout(()=>{e=null,ae(document)},250))});document.body?t.observe(document.body,{childList:!0,subtree:!0}):document.addEventListener("DOMContentLoaded",()=>{document.body&&t.observe(document.body,{childList:!0,subtree:!0})},{once:!0})}const Ne=T.firebase&&T.firebase.colecciones&&T.firebase.colecciones.presencia||"moncon_presencia_v1",Ut=9e4,Je=18e4,jt=6e4,$e="moncon_presence_tab_v1",_e=["#0284C7","#059669","#7C3AED","#DB2777","#EA580C","#0D9488","#4F46E5","#B45309"],qt={administrador:"Administrador",analista:"Analista",usuario:"Usuario"},Be={"index.html":"Portal Principal","ciclos.html":"Control de Ciclos","hallazgos.html":"Hallazgos y Seguimiento","ruf-rul.html":"RUF / RUL Predictivo","sensores-dynamox.html":"Sensores Dynamox","control-sap.html":"Control Gestión SAP","informes-om.html":"Informes OM","espectros-ia.html":"Diagnóstico Espectral IA","mapa-planta.html":"Mapa de Planta","biblioteca.html":"Biblioteca Técnica","usuarios.html":"Usuarios y Roles"};let C=null,k=null,E=null,G=null,V=null,W=null,Y=null,X={},P=null;const $=new Map,j=new Set;function Ot(){try{let e=sessionStorage.getItem($e);return e||(e="t"+Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4),sessionStorage.setItem($e,e)),e}catch{return"t_default"}}const Qe=Ot();function ne(){const e=Ge();if(Be[e])return{archivo:e,nombre:Be[e]};const t=(T.navegacion||[]).find(o=>Ve(o.href)===e);if(t&&t.etiqueta)return{archivo:e,nombre:t.etiqueta};const n=document.querySelector("header h1, main h1");if(n&&n.textContent.trim())return{archivo:e,nombre:n.textContent.trim()};const a=(document.title||"").split("|")[0].trim();return{archivo:e,nombre:a||e}}function Ee(e){const t=String(e||"").toLowerCase();return qt[t]||(e?String(e):"Usuario")}function zt(e){const t=String(e||"").trim();if(!t)return"US";const n=t.split(/\s+/).filter(Boolean);return n.length>=2?(n[0][0]+n[n.length-1][0]).toUpperCase():t.slice(0,2).toUpperCase()}function Gt(e){const t=String(e||"");let n=0;for(let a=0;a<t.length;a++)n=(n<<5)-n+t.charCodeAt(a)|0;return _e[Math.abs(n)%_e.length]}function Vt(){const e=window.MonconAuth,t=C?C.uid:"";if(!t||!e||!e.user||e.user.uid!==t)return null;const n=e.profile||{},a=(C.email||"").split("@")[0],o=String(n.nombre||C.displayName||a||"Usuario").trim(),r=String(e.role||"usuario").toLowerCase(),l=ne();return{uid:t,nombre:o,rol:r,moduloActual:l.nombre,moduloArchivo:l.archivo,editandoRegistro:P||null,timestamp:Date.now()}}async function U(){if(!E)return;const e=Vt();if(e)try{await J(E,e)}catch(t){console.warn("Presencia no sincronizada:",t&&t.message?t.message:t)}}function et(){if(W&&(clearInterval(W),W=null),Y&&(clearInterval(Y),Y=null),typeof G=="function"&&(G(),G=null),typeof V=="function"&&(V(),V=null),document.removeEventListener("visibilitychange",tt),E){try{Pe(E)}catch{}E=null}k=null,X={},$.clear(),j.clear(),q()}function Z(){if(!C)return;const e=window.MonconAuth;if(!e||!e.user||e.user.uid!==C.uid)return;if(k===C.uid&&E){U();return}et(),k=C.uid,E=L(S,`${Ne}/${k}/${Qe}`);const t=L(S,".info/connected");V=ke(t,a=>{if(a.val()===!0&&E){try{ft(E).remove().catch(()=>{})}catch{}U()}});const n=L(S,Ne);G=ke(n,a=>{X=a.val()||{},Wt(X),q(),Xt()},a=>{console.warn("Lectura de presencia no disponible:",a&&a.message?a.message:a)}),W=setInterval(()=>{document.visibilityState!=="hidden"&&U()},Ut),Y=setInterval(()=>{document.visibilityState!=="hidden"&&q()},jt),document.addEventListener("visibilitychange",tt)}function tt(){document.visibilityState==="visible"&&(U(),q())}function Wt(e){const t=Date.now(),n=new Set;Object.entries(e||{}).forEach(([a,o])=>{!o||typeof o!="object"||Object.entries(o).forEach(([r,l])=>{if(!l||typeof l!="object")return;const i=`${a}/${r}`;n.add(i);const m=Number(l.timestamp||0),d=$.get(i);if(d)m!==d.remoteTs&&$.set(i,{remoteTs:m,lastLocalActivity:t});else{const f=t-m;let s=t;(f>Je||f>0)&&(s=t-f),$.set(i,{remoteTs:m,lastLocalActivity:s})}})});for(const a of Array.from($.keys()))n.has(a)||$.delete(a)}function oe(){const e=Date.now(),t=[];return Object.entries(X||{}).forEach(([n,a])=>{!a||typeof a!="object"||Object.entries(a).forEach(([o,r])=>{if(!r||typeof r!="object")return;const l=n===k&&o===Qe,i=$.get(`${n}/${o}`),m=i?e-i.lastLocalActivity:e-Number(r.timestamp||0);!l&&m>Je||t.push({uid:String(r.uid||n),tabId:o,nombre:String(r.nombre||"Usuario").trim(),rol:String(r.rol||"usuario").toLowerCase(),moduloActual:String(r.moduloActual||"Suite MONCON").trim(),moduloArchivo:String(r.moduloArchivo||"").toLowerCase(),editandoRegistro:r.editandoRegistro?String(r.editandoRegistro).trim():null,timestamp:Number(r.timestamp||e)})})}),t}function at(e){const t=ne().archivo,n=new Map;e.forEach(o=>{const r=n.get(o.uid);if(!r){n.set(o.uid,{...o});return}const l=o.moduloArchivo===t,i=r.moduloArchivo===t;(l&&!i||o.editandoRegistro&&!r.editandoRegistro||o.timestamp>r.timestamp)&&n.set(o.uid,{...o,editandoRegistro:o.editandoRegistro||r.editandoRegistro})});const a=Array.from(n.values());return a.sort((o,r)=>{const l=o.uid===k?1:0,i=r.uid===k?1:0;if(l!==i)return l-i;const m=o.moduloArchivo===t?0:1,d=r.moduloArchivo===t?0:1;return m!==d?m-d:o.nombre.localeCompare(r.nombre)}),a}function fe(e,t){e.dataset.presenceSig!==t&&(e.dataset.presenceSig=t,e.innerHTML=t)}function Yt(e){const t=document.getElementById("monconPresenceSlot");if(!t)return;const n=at(e);if(!n.length){fe(t,"");return}const a=ne().archivo,o=n.slice(0,5),r=n.length-o.length,l=o.map(d=>{const f=d.uid===k,s=!f&&d.moduloArchivo===a,c=Ee(d.rol),u=d.editandoRegistro?` · Editando: ${d.editandoRegistro}`:"",g=f?" (Tú)":"",p=`${d.nombre}${g} (${c}) — Viendo: ${d.moduloActual}${u}`,x=Gt(d.uid),h=["moncon-presence-avatar",f?"is-self":"",s?"is-same-module":""].filter(Boolean).join(" "),b=d.editandoRegistro?"moncon-presence-dot is-editing":"moncon-presence-dot";return`
      <span class="${h}" style="background:${x} !important;" title="${A(p)}" data-tooltip="${A(p)}" aria-label="${A(p)}">
        ${A(zt(d.nombre))}
        <span class="${b}"></span>
      </span>
    `}).join(""),i=r>0?`<span class="moncon-presence-avatar" style="background:#334155 !important;" title="${r} usuario(s) adicional(es) conectado(s)">+${r}</span>`:"",m=`
    <div class="moncon-presence-pill" role="group" aria-label="Usuarios conectados en tiempo real">
      <div class="moncon-presence-list">${l}${i}</div>
      <span class="moncon-presence-count">${n.length} en línea</span>
    </div>
  `;fe(t,m)}function nt(e){return e.length<=1?e[0]||"":e.length===2?`${e[0]} y ${e[1]}`:`${e.slice(0,-1).join(", ")} y ${e[e.length-1]}`}function Kt(e){const t=ne().archivo,n=new Map;e.forEach(s=>{if(!k||s.uid===k||s.moduloArchivo!==t)return;const c=n.get(s.uid);(!c||s.editandoRegistro&&!c.editandoRegistro)&&n.set(s.uid,s)});const a=Array.from(n.values()),o=document.getElementById("monconConcurrencyWrap");if(!a.length){o&&o.remove();return}let r=o;if(!r){const s=document.querySelector("header.glass-header")||document.querySelector("header");if(!s)return;r=document.createElement("div"),r.id="monconConcurrencyWrap",r.className="moncon-concurrency-wrap ui-fade-in",r.setAttribute("role","status"),r.setAttribute("aria-live","polite"),s.insertAdjacentElement("afterend",r)}const l=nt(a.map(s=>s.nombre)),i=a.length===1?"está":"están",d=a.filter(s=>s.editandoRegistro).map(s=>`
    <span class="moncon-concurrency-chip">
      <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>
      <span>${A(s.nombre)}: ${A(s.editandoRegistro)}</span>
    </span>
  `).join(""),f=`
    <div class="moncon-concurrency-banner">
      <div>
        ⚠️ <strong>${A(l)}</strong> también ${i} trabajando en este módulo ahora mismo. Coordina antes de guardar o importar datos masivos para evitar sobrescribir cambios.
      </div>
      ${d?`<div class="flex flex-wrap items-center gap-1.5">${d}</div>`:""}
    </div>
  `;fe(r,f)}function q(){const e=oe();Yt(e),Kt(e)}function Xt(){if(!P||!k)return;const e=P.toUpperCase();oe().forEach(n=>{if(n.uid===k||!n.editandoRegistro||n.editandoRegistro.toUpperCase()!==e)return;const a=`${n.uid}::${e}`;j.has(a)||(j.add(a),H(`⚠️ ${n.nombre} (${Ee(n.rol)}) también abrió la edición de "${P}". Coordina antes de guardar.`,{type:"warning",title:"Edición simultánea en curso",duration:6500}))})}function ot(e=null){const t=e==null?"":String(e).trim();if(!t)return P=null,j.clear(),E&&k&&Se(E,{editandoRegistro:null,timestamp:Date.now()}).catch(()=>{}),{activo:!1,enConflicto:!1,usuarios:[]};const n=t.toUpperCase(),a=oe().filter(o=>o.uid!==k&&o.editandoRegistro&&o.editandoRegistro.toUpperCase()===n);if(a.length>0){const o=Array.from(new Map(a.map(i=>[i.uid,i])).values()),r=nt(o.map(i=>`${i.nombre} (${Ee(i.rol)})`)),l=o.length===1?"está":"están";o.forEach(i=>j.add(`${i.uid}::${n}`)),H(`⚠️ ${r} ya ${l} editando "${t}" en este momento. Coordina antes de guardar para evitar sobrescribir sus cambios.`,{type:"warning",title:"Registro en edición por otro usuario",duration:7e3})}return P=t,E&&k&&Se(E,{editandoRegistro:t,timestamp:Date.now()}).catch(()=>{}),{activo:!0,enConflicto:a.length>0,usuarios:a}}function Zt(){return ot(null)}Fe(w,e=>{if(C=e||null,!e){et();return}Z()});document.addEventListener("visibilitychange",()=>{!document.hidden&&E&&U()});const rt=()=>{if(E)try{Pe(E)}catch{}};window.addEventListener("pagehide",rt);window.addEventListener("beforeunload",rt);We(Rt());document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>{pe(),Z()}):(pe(),Z());window.MonconUI={toast:H,confirm:Bt,getTheme:te,setTheme:Ye,toggleTheme:Pt,isEditMode:_,setEditMode:Xe,toggleEditMode:Ze,renderShell:pe,markActiveNav:z,marcarEdicion:ot,limpiarEdicion:Zt,obtenerConectados:()=>at(oe()),navegacion:T.navegacion};(function(){const a=new WeakMap;let o=null;function r(s){if(!s||s.dataset.noAutoPaginate==="true")return;const c=s.tBodies&&s.tBodies[0];if(!c)return;const u=Array.from(c.rows||[]),g=u.length;let p=s.nextElementSibling&&s.nextElementSibling.classList&&s.nextElementSibling.classList.contains("moncon-table-pager")?s.nextElementSibling:null;if(g<=60){u.forEach(v=>{v.dataset.monconPagedHidden==="1"&&(v.style.display="",delete v.dataset.monconPagedHidden)}),p&&p.remove();return}const x=a.get(s)||50;if(u.forEach((v,I)=>{I<x?v.dataset.monconPagedHidden==="1"&&(v.style.display="",delete v.dataset.monconPagedHidden):(v.style.display="none",v.dataset.monconPagedHidden="1")}),x>=g){p&&p.remove();return}p||(p=document.createElement("div"),p.className="moncon-table-pager flex items-center justify-center gap-2 py-2.5 text-xs",s.insertAdjacentElement("afterend",p));const h=Math.min(x,g),b=`${h}/${g}`;p.dataset.pagerSig!==b&&(p.dataset.pagerSig=b,p.innerHTML=`
      <span class="text-slate-400">Mostrando ${h} de ${g}</span>
      <button type="button" data-pager-more class="px-3 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/40 font-semibold">Mostrar 50 más</button>
      <button type="button" data-pager-all class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700">Ver todas</button>
    `,p.querySelector("[data-pager-more]").onclick=()=>{a.set(s,x+50),r(s)},p.querySelector("[data-pager-all]").onclick=()=>{a.set(s,g+1e4),r(s)})}function l(){document.querySelectorAll("table").forEach(r)}function i(){o&&clearTimeout(o),o=setTimeout(l,180)}const m=/^(TABLE|THEAD|TBODY|TR)$/;function d(s){for(let c=0;c<s.length;c++){const u=s[c];if(u.nodeType===1&&(m.test(u.tagName)||u.querySelector("table, tr")))return!0}return!1}function f(s){for(let c=0;c<s.length;c++){const u=s[c];if(u.target.nodeType===1&&m.test(u.target.tagName)||d(u.addedNodes)||d(u.removedNodes))return i()}}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>{l(),new MutationObserver(f).observe(document.body,{childList:!0,subtree:!0})}):(l(),new MutationObserver(f).observe(document.body,{childList:!0,subtree:!0}))})();(function(){if(["https://www.gstatic.com","https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com","https://cdnjs.cloudflare.com"].forEach(o=>{if(document.querySelector(`link[rel="preconnect"][href="${o}"]`))return;const r=document.createElement("link");r.rel="preconnect",r.href=o,r.crossOrigin="anonymous",document.head.appendChild(r)}),navigator.connection&&navigator.connection.saveData)return;const n=new Set;function a(o){const r=o&&o.closest?o.closest("a[href]"):null;if(!r)return;const l=r.getAttribute("href")||"";if(!l||l.startsWith("#")||l.startsWith("javascript:"))return;let i;try{i=new URL(r.href,window.location.href)}catch{return}if(i.origin!==window.location.origin||i.pathname===window.location.pathname||!/\.html$/i.test(i.pathname)&&!i.pathname.endsWith("/"))return;const m=i.pathname;if(n.has(m))return;n.add(m);const d=document.createElement("link");d.rel="prefetch",d.href=i.href,d.as="document",document.head.appendChild(d)}document.addEventListener("pointerenter",o=>a(o.target),!0),document.addEventListener("touchstart",o=>a(o.target),{passive:!0,capture:!0})})();(function(){if(typeof document>"u"||typeof HTMLTextAreaElement>"u")return;function t(a){if(!a||a.tagName!=="TEXTAREA"||a.dataset.noAutogrow==="1"||a.offsetParent===null&&a.getBoundingClientRect().height===0)return;const o=a.id==="panchaDescInput"?160:680,r=Number(a.dataset.minHeight)||a.getBoundingClientRect().height||64;!a.dataset.minHeight&&r>=40&&(a.dataset.minHeight=String(Math.round(r)));const l=Number(a.dataset.minHeight)||64;a.style.height="auto";const i=Math.min(o,Math.max(l,a.scrollHeight+4));a.style.height=`${i}px`,a.style.overflowY=a.scrollHeight+4>o?"auto":"hidden"}function n(){document.querySelectorAll("textarea").forEach(t)}try{const a=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value");a&&a.set&&a.get&&!HTMLTextAreaElement.prototype.__monconAutoGrowPatched&&(Object.defineProperty(HTMLTextAreaElement.prototype,"value",{configurable:!0,enumerable:a.enumerable,get(){return a.get.call(this)},set(o){a.set.call(this,o),requestAnimationFrame(()=>t(this))}}),HTMLTextAreaElement.prototype.__monconAutoGrowPatched=!0)}catch{}document.addEventListener("input",a=>{a.target&&a.target.tagName==="TEXTAREA"&&t(a.target)},!0),document.addEventListener("change",a=>{a.target&&a.target.tagName==="TEXTAREA"&&t(a.target)},!0),document.addEventListener("focus",a=>{a.target&&a.target.tagName==="TEXTAREA"&&t(a.target)},!0),document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>setTimeout(n,120)):setTimeout(n,120),document.addEventListener("moncon-auth-ready",()=>setTimeout(n,250))})();(function(){if(typeof navigator>"u"||!("serviceWorker"in navigator))return;let t=!1;navigator.serviceWorker.addEventListener("controllerchange",()=>{t||(t=!0,window.location.reload())});function n(o){if(document.getElementById("monconSwUpdateBanner"))return;const r=document.createElement("button");r.id="monconSwUpdateBanner",r.type="button",r.className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[10060] mp-btn mp-btn--primary px-4 py-2.5 text-xs font-bold shadow-2xl rounded-full",r.innerHTML='<i class="fa-solid fa-rotate mr-1.5"></i>Hay una versión nueva, toca para actualizar',r.addEventListener("click",()=>{r.disabled=!0,r.textContent="Actualizando...",o?o.postMessage({type:"SKIP_WAITING"}):window.location.reload()}),document.body.appendChild(r)}function a(o){o&&(o.waiting&&navigator.serviceWorker.controller&&n(o.waiting),o.addEventListener("updatefound",()=>{const r=o.installing;r&&r.addEventListener("statechange",()=>{r.state==="installed"&&navigator.serviceWorker.controller&&n(r)})}))}window.addEventListener("load",()=>{navigator.serviceWorker.getRegistration("./sw.js").then(o=>o||navigator.serviceWorker.register("./sw.js")).then(a).catch(()=>{})})})();(function(){function t(){const n=document.querySelector("header .moncon-nav, header nav, header .max-w-\\[1500px\\], header .max-w-\\[1600px\\], header > div");if(!n||document.getElementById("monconMobileNavBtn"))return;const a=document.createElement("div");a.className="relative inline-block",a.style.position="relative",a.style.zIndex="60";const o=document.createElement("button");o.id="monconMobileNavBtn",o.type="button",o.setAttribute("aria-expanded","false"),o.setAttribute("aria-haspopup","menu"),o.setAttribute("aria-label","Abrir menú de módulos"),o.className="dia-btn inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold",o.style.cursor="pointer",o.innerHTML='<i class="fa-solid fa-bars" aria-hidden="true"></i><span>Menú</span>';const r=document.createElement("div");r.id="monconModulesDropdown",r.setAttribute("role","menu"),r.hidden=!0,r.style.cssText=["position:absolute","left:0","top:calc(100% + 8px)","min-width:240px","max-height:70vh","overflow-y:auto","padding:8px","border-radius:20px","background:var(--hark-data-bg, rgba(29,29,31,0.92))","backdrop-filter:blur(40px) saturate(1.6)","-webkit-backdrop-filter:blur(40px) saturate(1.6)","border:1px solid var(--hark-glass-border, rgba(255,255,255,0.16))","box-shadow:0 18px 48px rgba(0,0,0,0.32)","display:grid","gap:2px","z-index:9999"].join(";");const l=(location.pathname.split("/").pop()||"index.html").toLowerCase();(Array.isArray(T.navegacion)?T.navegacion:[]).forEach(c=>{const u=document.createElement("a");u.href=c.href,u.setAttribute("role","menuitem");const g=String(c.href||"").toLowerCase().endsWith(l);g&&(u.classList.add("is-active"),u.setAttribute("aria-current","page")),u.style.cssText=["display:flex","align-items:center","gap:10px","padding:10px 14px","border-radius:14px","font-size:14px","font-weight:"+(g?"600":"500"),"text-decoration:none"].join(";"),u.innerHTML=`<i class="fa-solid ${c.icono}" aria-hidden="true" style="width:16px;text-align:center;"></i><span>${A(c.etiqueta)}</span>`,Array.isArray(c.roles)&&c.roles.length&&u.setAttribute("data-roles",c.roles.join(",")),r.appendChild(u)});const m=c=>{const u=typeof c=="boolean"?c:r.hidden;r.hidden=!u,r.style.display=u?"grid":"none",o.setAttribute("aria-expanded",u?"true":"false")};m(!1),o.addEventListener("click",c=>{c.stopPropagation(),m()}),document.addEventListener("click",c=>{a.contains(c.target)||m(!1)}),document.addEventListener("keydown",c=>{c.key==="Escape"&&m(!1)}),a.append(o,r);const d=document.querySelector("header .moncon-nav-brand");d?(d.style.display="flex",d.style.alignItems="center",d.style.gap="12px",d.insertBefore(a,d.firstChild)):n.parentNode.insertBefore(a,n);const f=document.getElementById("authAccessSlot"),s=document.querySelector("header .moncon-nav-actions");f&&s&&!s.contains(f)&&s.appendChild(f)}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",t):t(),document.addEventListener("moncon-auth-ready",t)})();
