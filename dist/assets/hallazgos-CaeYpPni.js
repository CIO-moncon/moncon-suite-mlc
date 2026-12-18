import{d as w,s as De,c as K,h as it}from"./tarjetas-2V7jB93Z.js";import"./tv-kpR8DJQz.js";import"./audit-Bd_7vim_.js";import{g as rt}from"./pdf-report-Dj1BI-6N.js";import{e as he,a as ct}from"./vendor-loader-C8Vx4cAe.js";import{update as k,ref as H,onValue as be,get as we,set as lt}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";import{ref as qe,uploadBytesResumable as Ne,getDownloadURL as _e}from"https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";import{e as Fe,g as dt}from"./pancha-router-DoeKp9AY.js";import"https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";import"https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";function h(e){const o=String(e??""),t=/error|no se pudo|solo se|debe|ingresa|pega |formato|por favor/i.test(o)?"error":"success";window.MonconUI.toast(o,{type:t})}function J(e){const o=e.getFullYear(),t=String(e.getMonth()+1).padStart(2,"0"),n=String(e.getDate()).padStart(2,"0");return`${o}-${t}-${n}`}function b(){return J(new Date)}function T(e,o){let t=e?new Date(e+"T00:00:00"):new Date;return isNaN(t.getTime())&&(t=new Date),t.setDate(t.getDate()+(Number(o)||0)),J(t)}function O(e){return/^MH\d{3,6}[A-Z]?$/.test(String(e||"").trim().toUpperCase())}const He={TERRENO:"Terreno",PLATAFORMA:"Plataforma análisis",SAP:"Aviso SAP / OM",EXTERNO:"Reporte externo"},ke="moncon_hallazgos_freq_v1",z={CRITICA:3,ALTA:7,MEDIA:15};let R={...z};function ut(){try{const e=JSON.parse(localStorage.getItem(ke)||"null");e&&typeof e=="object"&&["CRITICA","ALTA","MEDIA"].forEach(o=>{const t=parseInt(e[o],10);Number.isFinite(t)&&t>=1&&t<=365&&(R[o]=t)})}catch(e){console.warn("No se pudo leer la configuración de frecuencias:",e)}}function Ue(){try{localStorage.setItem(ke,JSON.stringify(R))}catch(e){console.warn("No se pudo guardar la configuración de frecuencias:",e)}}function Ae(e){return R[e]||z.ALTA}function ye(){const e=(o,t)=>{const n=document.getElementById(o);n&&(n.textContent=t)};e("freqHintCritica",R.CRITICA),e("freqHintAlta",R.ALTA),e("freqHintMedia",R.MEDIA)}function pt(){document.getElementById("cfgFreqCritica").value=R.CRITICA,document.getElementById("cfgFreqAlta").value=R.ALTA,document.getElementById("cfgFreqMedia").value=R.MEDIA,document.getElementById("freqConfigModal").classList.remove("hidden")}function mt(){const e=(o,t)=>{const n=parseInt(document.getElementById(o).value,10);return Number.isFinite(n)?Math.max(1,Math.min(365,n)):t};R={CRITICA:e("cfgFreqCritica",z.CRITICA),ALTA:e("cfgFreqAlta",z.ALTA),MEDIA:e("cfgFreqMedia",z.MEDIA)},Ue(),B("freqConfigModal"),ye(),N(`Frecuencias actualizadas: Crítica ${R.CRITICA}D · Alta ${R.ALTA}D · Media ${R.MEDIA}D.`)}function gt(e=!1){R={...z},Ue(),document.getElementById("cfgFreqCritica").value=R.CRITICA,document.getElementById("cfgFreqAlta").value=R.ALTA,document.getElementById("cfgFreqMedia").value=R.MEDIA,ye(),e&&B("freqConfigModal"),N("Frecuencias restauradas a los valores por defecto.")}ut();function U(e){return He[e]||He.TERRENO}const je=["TERRENO","PLATAFORMA","SAP","EXTERNO"];function Me(){return{TERRENO:0,PLATAFORMA:0,SAP:0,EXTERNO:0}}function me(e){return je.filter(o=>e&&e[o]).map(o=>`${U(o)} ${e[o]}`).join(" · ")}function L(e){return Array.isArray(e&&e.seguimientos)?e.seguimientos.filter(o=>o&&o.nota):[]}function Re(e){const o=L(e);return o.length?o.slice().sort((t,n)=>String(n.fecha||"").localeCompare(String(t.fecha||"")))[0]:null}function N(e,o=!1){window.MonconUI.toast(e,{type:o?"error":"success"})}const P={MH3121:"AR61",MH3471:"AR82",MH3479:"AR82",MH2716:"AR53",MH2717:"AR53",MH27100A:"AR61",MH27100B:"AR61",MH3410:"AR53",MH3403:"AR53",MH2793:"AR61",MH2709:"AR52",MH3411:"AR53",MH3412:"AR53",MH3421:"AR53",MH3422:"AR53",MH3423:"AR53",MH3020:"AR84",MH3321:"AR82",MH3322:"AR82",MH3323:"AR82",MH3324:"AR82",MH3003:"AR54",MH2713:"AR52",MH2728:"AR54",MH3280:"AR61",MH2726:"AR54",MH2724:"AR54",MH27155:"AR54",MH2421:"AR82",MH27203:"AR82",MH27206:"AR82",MH27207:"AR82",MH27210:"AR82",MH27153:"AR54",MH3443:"AR61",MH3442:"AR61",MH3444:"AR61",MH3445:"AR61",MH3446:"AR61",MH3447:"AR61",MH27306:"AR84",MH3448:"AR61",MH3449:"AR61",MH3450:"AR61",MH3451:"AR61",MH27138:"AR54",MH27136:"AR54",MH27144:"AR54",MH27143:"AR54",MH2702:"AR50",MH3472:"AR82",MH3473:"AR82",MH3474:"AR82",MH3475:"AR82",MH3476:"AR82",MH3477:"AR82",MH3478:"AR82",MH3480:"AR82",MH27100:"AR61",MH27101:"AR61",MH3120:"AR61",MH3481:"AR82",MH3482:"AR82",MH3483:"AR82",MH3484:"AR82",MH3485:"AR82",MH3486:"AR82",MH27501:"AR84",MH27502:"AR84",MH27504:"AR84",MH27505:"AR84",MH3103:"AR52",MH2401:"AR51",MH2701:"AR51",MH2730:"AR54",MH2727:"AR54",MH2501:"AR52",MH2708:"AR52",MH2710:"AR52",MH2712:"AR52",MH2714:"AR52",MH27141:"AR54",MH2729:"AR54",MH2798:"AR61",AR52:"AR52",AR82:"AR82",MH2720:"AR52",MH2721:"AR52",MH27401:"AR55",MH27402:"AR55",MH27403:"AR55",MH27404:"AR55",MH27405:"AR55",MH27406:"AR55",MH27407:"AR55",MH27408:"AR55",MH3141:"AR55",MH3142:"AR55",MH2741:"AR55",MH3401:"AR53",MH3402:"AR53",MH3404:"AR53",MH3405:"AR53",MH3406:"AR53",MH3407:"AR53",MH3408:"AR53",MH3409:"AR53",MH3424:"AR53",MH27133:"AR54",MH27134:"AR54",MH27135:"AR54",MH2718A:"AR49",MH2718:"AR49",MH2718B:"AR49",MH2703:"AR52",MH2704:"AR52",MH2705:"AR52",MH2706:"AR52",MH2711:"AR52",MH27204:"AR52",MH27205:"AR52",MH3102:"AR52",MH27208:"AR82",MH27211:"AR82",MH27213:"AR82",MH27214:"AR82",MH27215:"AR82",MH27216:"AR82",MH27219:"AR82",MH27220:"AR82",MH3105:"AR82",MH27302:"AR84",MH27303:"AR84",MH27304:"AR84",MH27305:"AR84",MH2790:"AR61",MH2791:"AR61",MH27310:"AR84",MH3130:"AR84",MH27150:"AR61",MH27151:"AR61",MH2780:"AR61",MH2781:"AR61",MH2782:"AR61",MH2783:"AR61",MH2785:"AR61",MH2786:"AR61",MH2787:"AR61",MH2788:"AR61",MH2715:"AR52",MH3104:"AR82",MH4044:"AR82",MH4045:"AR82",MH2784:"AR61",MH2792:"AR61",MH2794:"AR61",MH2795:"AR61",MH2796:"AR61",MH2797:"AR61",MH2799:"AR61",MH3101:"AR51",MH3413:"AR53",MH3414:"AR53",MH3415:"AR53",MH3416:"AR53",MH3417:"AR53",MH3418:"AR53",MH3419:"AR53",MH3420:"AR53",MH3002:"AR54",MH27209:"AR82",MH27212:"AR82",MH2402:"AR52",MH2502:"AR82",MH8005C:"SSEE",MH8005D:"SSEE",MH8100:"SSEE",MH27503:"AR54",MH81100:"SSEE",MH8005B:"LINEA ELECTRICA",MH4004:"AR50",MH4043:"AR82",MH8001:"SSEE",MH8004B:"LITR",MH2723:"AR54",MH8005A:"LINEA ELECTRICA",MH4041:"AR82",MH3256:"AR61",MH3257:"AR61",MH3258:"AR61",MH3259:"AR61",MH3260:"AR61",MH3261:"AR61",MH3262:"AR61",MH3263:"AR61",MH3264:"AR61",MH3265:"AR61",MH3266:"AR61",MH3267:"AR61",MH3268:"AR61",MH3269:"AR61",MH3270:"AR61",MH3271:"AR61",MH3001:"AR54",MH27137:"AR54",MH27120:"AR61",MH27148:"AR61",MH27149:"AR61",MH3212:"AR53",MH3213:"AR53",MH3216:"AR53",MH3217:"AR53",MH3218:"AR53",MH3219:"AR53",MH3220:"AR53",MH3221:"AR53",MH3222:"AR53",MH3223:"AR53",MH3252:"AR61",MH3253:"AR61",MH3254:"AR61",MH3255:"AR61",MH4042:"AR82",MH3201:"AR50",MH3202:"AR50",MH3203:"AR50",MH3204:"AR50",MH3205:"AR50",MH4001:"AR51",MH4005:"AR52",MH27142:"AR54",MH4069:"AR49",M22402:"AR52",MH3287:"AR82",MH3288:"AR82",AR55:"AR55",AR84:"AR84",AR49:"AR49",AR53:"AR53",MH3290:"AR82",MH3293:"AR82",MH3294:"AR82",MH3295:"AR82",MH3296:"AR82",MH3297:"AR82",MH3291:"AR82",MH3292:"AR82",MH3207:"AR52",MH3208:"AR52",MH3209:"AR52",MH3210:"AR52",MH3289:"AR82",MH27147:"AR61"},Ce=[{id:"H-1001",area:"AR50",equipo:"MH2702",componente:"Polea Cola / N6",tecnica:"Ultrasonido / END",severidad:"CRITICA",aviso:"A1 15984133",fechaDeteccion:"2026-11-27",freqDias:3,proximoSeg:"2026-12-03",descripcion:"Movimiento anormal en polea de cola y fisura detectada por tintas penetrantes en zona N6.",accion:"Monitoreo continuo y programación de cambio en próxima parada de planta.",foto:"",estado:"ACTIVO",fechaResuelto:"",notaCierre:""},{id:"H-1002",area:"AR82",equipo:"MH3323",componente:"Excitatriz Lado Motriz (LM)",tecnica:"Termografía",severidad:"ALTA",aviso:"A1 15984115",fechaDeteccion:"2026-11-28",freqDias:7,proximoSeg:"2026-12-05",descripcion:"Alza térmica en excitatriz LM (98.5 °C vs 82.3 °C lado libre) y tendencia al alza en Dynamox.",accion:"Control termográfico semanal y verificación de lubricación.",foto:"",estado:"ACTIVO",fechaResuelto:"",notaCierre:""},{id:"H-1003",area:"AR52",equipo:"MH2706",componente:"Reductor Principal",tecnica:"Termografía",severidad:"CRITICA",aviso:"A1 15984142",fechaDeteccion:"2026-11-27",freqDias:7,proximoSeg:"2026-12-04",descripcion:"Temperatura de carcasa de reductor sobre 100 °C en operación plena.",accion:"Revisar nivel/estado de aceite y enfriamiento.",foto:"",estado:"ACTIVO",fechaResuelto:"",notaCierre:""},{id:"H-1004",area:"AR84",equipo:"MH27306",componente:"Estructura / Conjunto Motriz",tecnica:"Vibraciones",severidad:"ALTA",aviso:"",fechaDeteccion:"2026-11-27",freqDias:7,proximoSeg:"2026-12-04",descripcion:"Debilidad estructural en base y vibración global al alza en espectro.",accion:"Inspección de pernos de anclaje y refuerzo estructural.",foto:"",estado:"ACTIVO",fechaResuelto:"",notaCierre:""}],Y="moncon_hallazgos_v4",le="moncon_hallazgos_v3",Se="moncon_hallazgos_meta_v4",ge="moncon_ciclos_config_v3";let x=[],j={},G=null,fe=null,ee=null,V="",C=[];const xe=6,ft=15*1024*1024,ve=45;function Ee(e="modificar hallazgos"){return window.MonconUI&&typeof window.MonconUI.isEditMode=="function"&&!window.MonconUI.isEditMode()?(window.MonconUI.toast(`Modo solo lectura activo. Activa "Modo edición" en la barra superior para ${e}.`,{type:"warning"}),!1):!0}let te="ALL";const ze="moncon_hallazgos_period_v1";let S="ALL";function xt(){try{const e=localStorage.getItem(ze);["ALL","12","6","3"].includes(e)&&(S=e)}catch(e){console.warn("No se pudo leer el periodo de análisis:",e)}}function vt(e){S=["ALL","12","6","3"].includes(String(e))?String(e):"ALL";try{localStorage.setItem(ze,S)}catch(t){console.warn("No se pudo guardar el periodo de análisis:",t)}const o=document.getElementById("analysisPeriod");o&&(o.value=S),Ge()}function ht(){if(S==="ALL")return"";const e=(document.getElementById("todayRefInput")||{}).value||b(),o=new Date(e+"T00:00:00"),t=isNaN(o.getTime())?new Date:o,n=new Date(t.getFullYear(),t.getMonth()-(Number(S)-1),1);return J(n)}function Z(){const e=ht();return e?x.filter(o=>String(o.fechaDeteccion||"")>=e):x}function ne(){if(S!=="ALL")return Number(S);const e=x.map(i=>String(i.fechaDeteccion||"")).filter(i=>/^\d{4}-\d{2}/.test(i)).sort();if(!e.length)return 12;const o=new Date(e[0]+"T00:00:00"),t=(document.getElementById("todayRefInput")||{}).value||b(),n=new Date(t+"T00:00:00");if(isNaN(o.getTime())||isNaN(n.getTime()))return 12;const a=(n.getFullYear()-o.getFullYear())*12+(n.getMonth()-o.getMonth())+1;return Math.max(1,Math.min(24,a))}xt();document.addEventListener("DOMContentLoaded",()=>{document.getElementById("todayRefInput").value=b(),ye();function e(){At(),bt()}window.MonconAuth&&window.MonconAuth.user?e():document.addEventListener("moncon-auth-ready",e,{once:!0});const o=document.getElementById("analysisPeriod");o&&(o.value=S),Q(),y(),document.getElementById("todayRefInput").addEventListener("change",y),document.getElementById("searchInput").addEventListener("input",Rt(y,200)),document.getElementById("areaFilter").addEventListener("change",y),document.getElementById("origenFilter").addEventListener("change",y),document.getElementById("sevFilter").addEventListener("change",y),document.getElementById("techFilter").addEventListener("change",y),document.getElementById("importFileInput").addEventListener("change",Zt)});function bt(){be(H(w,ge),e=>{j=e.val()||{}},e=>{console.error("Error leyendo configuración de ciclos:",e)})}let W=new Map,de=!1;function At(){be(H(w,Y),async e=>{const o=e.val();if(o)x=(Array.isArray(o)?o:Object.values(o)).filter(n=>n&&O(n.equipo)),W=new Map(x.map(n=>[n.id,JSON.stringify(n)]));else{if(await yt())return;const t=new URLSearchParams(window.location.search).get("demo")==="1";if(x=t?[...Ce]:[],W=new Map(x.map(n=>[n.id,JSON.stringify(n)])),t){const n={};Ce.forEach(a=>{n[a.id]=a}),k(H(w,Y),n).catch(a=>h("Error al cargar datos de ejemplo: "+a.message))}}Q(),y()},e=>{console.error("Error sincronizando hallazgos con Firebase:",e)})}async function yt(){var o;const e=window.MonconAuth&&window.MonconAuth.role;if(e!=="administrador"&&e!=="analista")return!1;if(de)return!0;de=!0;try{const t=await we(H(w,Se));if(t.val()&&t.val().migrado)return!1;const a=(await we(H(w,le))).val(),i=a?(Array.isArray(a)?a:Object.values(a)).filter(s=>s&&O(s.equipo)):[],c={};return i.forEach((s,d)=>{const u=s.id||`H-${Date.now()}-${d}`;c[u]={...s,id:u}}),Object.keys(c).length&&await k(H(w,Y),c),await lt(H(w,Se),{migrado:!0,origen:le,fecha:Date.now(),registros:i.length}),i.length&&((o=window.MonconAudit)==null||o.log("hallazgos","migracion",le,`${i.length} registros copiados a ${Y}`)),i.length>0}catch(t){return console.error("Error migrando hallazgos:",t),h("No se pudo migrar la bitácora: "+t.message),!1}finally{de=!1}}function D(){x=x.filter(a=>a&&O(a.equipo)),x.forEach(a=>{a.id||(a.id="H-"+Date.now()+"-"+Math.random().toString(36).slice(2,6)),a.id=String(a.id).replace(/[.#$\[\]\/]/g,"-")});const e={},o=[],t=new Set;if(x.forEach(a=>{t.add(a.id);const i=JSON.stringify(a),c=W.get(a.id);c!==i&&(e[a.id]=a,o.push(c===void 0?{tipo:"crear",nuevo:a}:{tipo:"modificar",previo:JSON.parse(c),nuevo:a}))}),W.forEach((a,i)=>{t.has(i)||(e[i]=null,o.push({tipo:"eliminar",previo:JSON.parse(a)}))}),!o.length)return;const n=new Map(x.map(a=>[a.id,JSON.stringify(a)]));k(H(w,Y),e).then(()=>{W=n,Mt(o)}).catch(a=>h("Error al sincronizar con Firebase: "+a.message))}function Mt(e){if(window.MonconAudit){if(e.length>25){window.MonconAudit.log("hallazgos","lote","bitácora",`${e.length} cambios sincronizados en lote`);return}e.forEach(o=>{const t=o.nuevo||o.previo,n=`${t.id} · ${t.equipo||""}`;let a=String(t.descripcion||"");o.tipo==="modificar"&&o.previo.estado!==o.nuevo.estado&&(a=`Estado ${o.previo.estado||"—"} → ${o.nuevo.estado||"—"}`),window.MonconAudit.log("hallazgos",o.tipo,n,a)})}}function Q(){const e=Object.keys(P).filter(a=>a.startsWith("MH")).sort();document.getElementById("eqList").innerHTML=e.map(a=>`<option value="${a}">${P[a]}</option>`).join("");const o=Array.from(new Set([...Object.values(P),...x.map(a=>a.area)].filter(Boolean))).sort(),t=document.getElementById("areaFilter"),n=t.value;t.innerHTML='<option value="ALL">Todas las Áreas</option>'+o.map(a=>`<option value="${p(a)}">${p(a)}</option>`).join(""),o.includes(n)&&(t.value=n)}function Pe(e){const o=e.trim().toUpperCase();P[o]&&(document.getElementById("fArea").value=P[o])}function Rt(e,o){let t;return(...n)=>{clearTimeout(t),t=setTimeout(()=>e(...n),o)}}function y(){x=x.filter(c=>c&&O(c.equipo));const e=document.getElementById("todayRefInput").value||b(),o=x.filter(c=>!["RESUELTO","CERRADO","MITIGADO","DESCARTADO"].includes(String(c.estado||"").toUpperCase())),t=x.filter(c=>["RESUELTO","CERRADO","MITIGADO"].includes(String(c.estado||"").toUpperCase())),n=o.filter(c=>c.severidad==="CRITICA").length,a=o.filter(c=>c.proximoSeg&&c.proximoSeg<=e).length,i=new Set(x.map(c=>c.equipo)).size;document.getElementById("kpiActivos").textContent=o.length,document.getElementById("kpiCriticos").textContent=n,document.getElementById("kpiSegVencido").textContent=a,document.getElementById("kpiResueltos").textContent=t.length,document.getElementById("kpiEquiposHist").textContent=i,document.getElementById("badgeActivosCount").textContent=o.length,document.getElementById("badgeResueltosCount").textContent=t.length,Et(o,e),Tt(t),Ge()}function Ve(e){const o=document.getElementById("searchInput").value.trim().toLowerCase(),t=document.getElementById("areaFilter").value,n=document.getElementById("origenFilter").value,a=document.getElementById("sevFilter").value,i=document.getElementById("techFilter").value,c=document.getElementById("todayRefInput").value||b();return e.filter(s=>{if(t!=="ALL"&&s.area!==t||n!=="ALL"&&(s.origen||"TERRENO")!==n||a!=="ALL"&&s.severidad!==a||i!=="ALL"&&s.tecnica!==i||te==="CRITICOS"&&s.severidad!=="CRITICA"||te==="SEGUIMIENTO_HOY"&&!(s.proximoSeg&&s.proximoSeg<=c))return!1;if(o){const d=L(s).map(g=>g.nota).join(" ");if(!`${s.equipo} ${s.area} ${s.componente} ${s.descripcion} ${s.aviso} ${s.accion} ${s.notaCierre} ${U(s.origen||"TERRENO")} ${d}`.toLowerCase().includes(o))return!1}return!0})}function Et(e,o){const t=Ve(e);t.sort((a,i)=>(a.proximoSeg||"9999").localeCompare(i.proximoSeg||"9999"));const n=document.getElementById("activosGrid");if(t.length===0){n.innerHTML=`
      <div class="col-span-full glass-card rounded-2xl p-10 text-center space-y-2">
        <i class="fa-solid fa-circle-check text-emerald-700 text-3xl"></i>
        <p class="text-sm font-bold text-slate-900">No hay condiciones activas con los filtros seleccionados</p>
        <p class="text-xs text-slate-500">Haz clic en "+ Nuevo Hallazgo" para registrar un dato de terreno o revisa el Histórico de Resueltos.</p>
      </div>`;return}n.innerHTML=t.map(a=>{let i="",c="border-slate-200";a.severidad==="CRITICA"?(i='<span class="px-1 py-0 rounded bg-rose-100 text-rose-700 border border-rose-200 text-[9px] font-bold">CRÍTICA</span>',c="border-rose-200"):a.severidad==="ALTA"?(i='<span class="px-1 py-0 rounded bg-amber-100 text-amber-700 border border-amber-300 text-[9px] font-bold">ALTA</span>',c="border-amber-200"):i='<span class="mp-chip mp-chip--caution text-[9px]">MEDIA</span>';const s=Math.max(1,Math.min(365,Number(a.freqDias)||7)),u=a.proximoSeg&&a.proximoSeg<=o?`<span class="text-purple-700 font-bold"><i class="fa-solid fa-bell mr-0.5"></i>${p(a.proximoSeg)}</span>`:`<span>Próx. ${p(a.proximoSeg||"—")}</span>`,g=a.foto?`<img src="${p(a.foto)}" alt="Evidencia ${p(a.equipo)}" class="w-full h-full object-cover" />`:'<i class="fa-solid fa-camera text-slate-400"></i>',r=x.filter(f=>f.equipo===a.equipo).length,m=Re(a);return m&&m.nota.length>160?m.nota.slice(0,160)+"":m&&m.nota,`
      <article onclick="openFindingDetail(${M(a.id)})" class="glass-card rounded-lg px-2.5 py-2 border ${c} flex items-center gap-2 cursor-pointer hover:shadow-md hover:border-sky-300 transition" title="Ver detalle del hallazgo">
        <div class="w-9 h-9 flex-shrink-0 rounded-md overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center">
          ${g}
        </div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="px-1 py-0 rounded bg-slate-100 text-slate-500 font-bold text-[9px] mono">${p(a.area)}</span>
            <span class="text-xs font-extrabold text-slate-900 mono">${p(a.equipo)}</span>
            ${i}
            <span class="ml-auto inline-flex items-center gap-1 text-[9px] text-slate-400 whitespace-nowrap">
              <i class="fa-solid fa-clock-rotate-left"></i>${r}
              <i class="fa-solid fa-chevron-right text-[8px] text-sky-600"></i>
            </span>
          </div>
          <div class="text-[10px] text-amber-700 truncate leading-tight mt-0.5">
            <i class="fa-solid fa-cog mr-0.5 text-[9px]"></i>${p(a.componente)}
            <span class="text-slate-400 mx-0.5">·</span><span class="text-slate-500 font-normal">${p(a.tecnica)}</span>
          </div>
          <p class="text-[10px] text-slate-600 leading-tight line-clamp-1 mt-0.5">${p(a.descripcion)}</p>
          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0 text-[9px] text-slate-400 leading-tight mt-0.5">
            <span class="mono"><i class="fa-regular fa-calendar mr-0.5"></i>${p(a.fechaDeteccion)}</span>
            ${a.aviso?`<span class="text-blue-600 font-semibold mono">${p(a.aviso)}</span>`:""}
            ${a.syncCiclos!==!1?`<span class="text-purple-600 font-semibold"><i class="fa-solid fa-arrows-rotate mr-0.5"></i>${s}D</span>`:""}
            ${u}
          </div>
        </div>
      </article>
    `}).join("")}function It(e){const o=x.find(r=>r.id===e);if(!o)return;const t=Math.max(1,Math.min(365,Number(o.freqDias)||7)),n=x.filter(r=>r.equipo===o.equipo).length,a=o.severidad==="CRITICA"?'<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold">🔴 CRÍTICA</span>':o.severidad==="ALTA"?'<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-300 text-[10px] font-bold">🟠 ALTA</span>':'<span class="mp-chip mp-chip--caution text-[10px]">MEDIA</span>',i=o.estado==="ACTIVO"?'<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-bold">ACTIVO</span>':'<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold">RESUELTO</span>',c=L(o).slice().sort((r,m)=>String(m.fecha||"").localeCompare(String(r.fecha||""))),s=c.length?c.map(r=>`
        <div class="border-l-2 border-sky-200 pl-2.5 py-0.5">
          <div class="text-[10px] font-bold text-slate-700 mono">${p(r.fecha)}${r.proximo?` <span class="font-normal text-slate-400">· próx. ${p(r.proximo)}</span>`:""}</div>
          <div class="text-[11px] text-slate-600">${p(r.nota)}</div>
        </div>
      `).join(""):'<p class="text-[11px] text-slate-500">Sin seguimientos registrados aún.</p>',d=Array.isArray(o.adjuntos)?o.adjuntos.filter(r=>r&&(r.url||r.thumbUrl)):[];let u="";d.length?u=`
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        ${d.map(r=>r.tipo==="video"?`<div class="rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                 <video controls preload="metadata" ${r.thumbUrl?`poster="${p(r.thumbUrl)}"`:""} class="w-full max-h-56 object-contain">
                   <source src="${p(r.url)}" type="${p(r.mimeType||"video/mp4")}" />
                 </video>
               </div>`:`<a href="${p(r.url||r.thumbUrl)}" target="_blank" rel="noopener" class="block">
                 <img src="${p(r.url||r.thumbUrl)}" loading="lazy" decoding="async" class="w-full h-44 object-cover rounded-xl border border-slate-200 hover:opacity-95" alt="Evidencia ${p(o.equipo)}" />
               </a>`).join("")}
      </div>
    `:o.foto?u=`<img src="${p(o.foto)}" loading="lazy" decoding="async" onclick="openPhotoViewer(${M(o.id)})" class="w-full max-h-64 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-95" alt="Evidencia ${p(o.equipo)}" />`:u='<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500"><i class="fa-solid fa-camera mr-1.5"></i>Sin fotos ni videos adjuntos</div>';const g=o.estado==="ACTIVO"?`
      <button onclick="postponeFindingFromDetail(${M(o.id)})" class="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold"><i class="fa-solid fa-forward-step mr-1"></i>+${t}d</button>
      <button onclick="followupFindingFromDetail(${M(o.id)})" class="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-semibold"><i class="fa-solid fa-notes-medical mr-1"></i>Seguimiento</button>
      <button onclick="resolveFindingFromDetail(${M(o.id)})" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"><i class="fa-solid fa-check mr-1"></i>Resolver</button>
    `:`
      <button onclick="reopenFindingFromDetail(${M(o.id)})" class="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-semibold"><i class="fa-solid fa-rotate-left mr-1"></i>Reabrir</button>
    `;document.getElementById("findingDetailTitle").textContent=`${o.equipo} · ${o.area}`,document.getElementById("findingDetailSub").textContent=`${o.componente} · ${o.tecnica} · ${U(o.origen||"TERRENO")} · Detectado ${o.fechaDeteccion}`,document.getElementById("findingDetailBody").innerHTML=`
    <div class="flex flex-wrap items-center gap-2">
      ${a}
      ${i}
      ${o.aviso?`<span class="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold mono">${p(o.aviso)}</span>`:""}
      ${o.syncCiclos!==!1?`<span class="px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-semibold"><i class="fa-solid fa-arrows-rotate mr-1"></i>Ciclos ${t}D</span>`:""}
    </div>

    ${u}

    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
      <div class="rounded-lg bg-sky-50 border border-sky-200 py-2">
        <div class="text-sm font-extrabold text-sky-700 mono">${p(o.fechaDeteccion)}</div>
        <div class="text-[9px] uppercase font-semibold text-sky-700/80">Detección</div>
      </div>
      <div class="rounded-lg bg-purple-50 border border-purple-200 py-2">
        <div class="text-sm font-extrabold text-purple-700 mono">${p(o.proximoSeg||"—")}</div>
        <div class="text-[9px] uppercase font-semibold text-purple-700/80">Próximo control</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-sm font-extrabold text-slate-700 mono">${t} días</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Frecuencia</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-sm font-extrabold text-slate-700 mono">${n}</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Registros equipo</div>
      </div>
    </div>

    <div>
      <h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1">Descripción del hallazgo</h4>
      <p class="text-xs text-slate-700 leading-relaxed">${p(o.descripcion)}</p>
    </div>

    ${o.accion?`<div><h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1">Plan / Acción recomendada</h4><p class="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">${p(o.accion)}</p></div>`:""}

    ${o.estado==="RESUELTO"&&o.notaCierre?`<div><h4 class="text-[10px] uppercase tracking-wider font-bold text-emerald-700 mb-1">Cierre (${p(o.fechaResuelto||"")})</h4><p class="text-[11px] text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 leading-relaxed">${p(o.notaCierre)}</p></div>`:""}

    <div>
      <h4 class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1.5">Memoria de seguimiento (${c.length})</h4>
      <div class="space-y-2 max-h-48 overflow-y-auto pr-1">${s}</div>
    </div>

    <div class="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
      <button onclick="openEquipmentHistory(${M(o.equipo)})" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"><i class="fa-solid fa-clock-rotate-left mr-1"></i>Historial equipo</button>
      <button onclick="editFindingFromDetail(${M(o.id)})" data-roles="administrador,analista" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"><i class="fa-solid fa-pen mr-1"></i>Editar</button>
      <span data-roles="administrador,analista" class="contents">${g}</span>
      <button onclick="closeModal('findingDetailModal')" class="px-3 py-1.5 rounded-lg text-xs bg-slate-100 text-slate-500">Cerrar</button>
    </div>
  `,document.getElementById("findingDetailModal").classList.remove("hidden")}function $t(e){B("findingDetailModal"),We(e)}function wt(e){B("findingDetailModal"),Qe(e)}function Ht(e){B("findingDetailModal"),Ze(e)}function Ct(e){B("findingDetailModal"),Ke(e)}function St(e){B("findingDetailModal"),et(e)}function Tt(e){const o=Ve(e);o.sort((n,a)=>(a.fechaResuelto||"").localeCompare(n.fechaResuelto||""));const t=document.getElementById("historicoTableBody");if(o.length===0){t.innerHTML='<tr><td colspan="10" class="py-8 text-center text-slate-500">Aún no hay hallazgos marcados como resueltos en esta vista.</td></tr>';return}t.innerHTML=o.map(n=>`
    <tr class="hover:bg-slate-100 transition">
      <td class="py-2.5 px-3.5">
        ${n.foto?`<img src="${p(n.foto)}" loading="lazy" decoding="async" onclick="openPhotoViewer(${M(n.id)})" class="w-12 h-10 object-cover rounded border border-slate-200 cursor-pointer hover:scale-110 transition" />`:'<span class="text-slate-500 text-[10px]">Sin foto</span>'}
      </td>
      <td class="py-2.5 px-3 font-semibold text-slate-500 mono">${p(n.area)}</td>
      <td class="py-2.5 px-3">
        <button onclick="openEquipmentHistory(${M(n.equipo)})" class="font-bold text-slate-900 hover:text-blue-600 mono underline decoration-slate-300">${p(n.equipo)}</button>
      </td>
      <td class="py-2.5 px-3 text-amber-700 font-medium">${p(n.componente)}</td>
      <td class="py-2.5 px-3 text-slate-500">${p(n.tecnica)}</td>
      <td class="py-2.5 px-3 max-w-[240px] truncate text-slate-500" title="${p(n.descripcion)}">${p(n.descripcion)}</td>
      <td class="py-2.5 px-3 mono text-slate-500 whitespace-nowrap">${p(n.fechaDeteccion)}</td>
      <td class="py-2.5 px-3 mono text-emerald-700 font-bold whitespace-nowrap">${p(n.fechaResuelto)}</td>
      <td class="py-2.5 px-3 max-w-[240px] truncate text-emerald-200/90" title="${p(n.notaCierre)}">${p(n.notaCierre)}</td>
      <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-1" data-roles="administrador,analista">
        <button onclick="reopenFinding(${M(n.id)})" title="Reabrir condición (volver a Activos)" class="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px]">
          <i class="fa-solid fa-rotate-left"></i>
        </button>
        <button onclick="deleteFinding(${M(n.id)})" title="Eliminar registro" class="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px]">
          <i class="fa-solid fa-trash"></i>
        </button>
      </td>
    </tr>
  `).join("")}function ae(e=x){const o=new Map;for(const t of e){o.has(t.equipo)||o.set(t.equipo,{equipo:t.equipo,area:t.area,total:0,activos:0,resueltos:0,criticos:0,criticosActivos:0,ultimo:"",origenes:Me(),componentes:{},tecnicas:{}});const n=o.get(t.equipo);n.total++,t.estado==="ACTIVO"?n.activos++:n.resueltos++,t.severidad==="CRITICA"&&(n.criticos++,t.estado==="ACTIVO"&&n.criticosActivos++),String(t.fechaDeteccion||"")>n.ultimo&&(n.ultimo=t.fechaDeteccion||""),n.origenes[t.origen||"TERRENO"]++;const a=t.componente||"General";n.componentes[a]=(n.componentes[a]||0)+1,n.tecnicas[t.tecnica]=(n.tecnicas[t.tecnica]||0)+1}return Array.from(o.values()).map(t=>({...t,tasaResolucion:t.total?Math.round(t.resueltos/t.total*100):0})).sort((t,n)=>n.total-t.total||n.activos-t.activos)}function se(e=x){const o=new Map;for(const t of e){const n=t.area||"SIN ÁREA";o.has(n)||o.set(n,{area:n,total:0,activos:0,resueltos:0,criticos:0,criticosActivos:0,origenes:Me(),equipos:new Map,componentes:new Map});const a=o.get(n);a.total++,t.estado==="ACTIVO"?a.activos++:a.resueltos++,t.severidad==="CRITICA"&&(a.criticos++,t.estado==="ACTIVO"&&a.criticosActivos++),a.origenes[t.origen||"TERRENO"]++,a.equipos.set(t.equipo,(a.equipos.get(t.equipo)||0)+1);const i=t.componente||"General";a.componentes.set(i,(a.componentes.get(i)||0)+1)}return Array.from(o.values()).map(t=>{const n=Array.from(t.equipos.entries()).sort((i,c)=>c[1]-i[1])[0]||["—",0],a=Array.from(t.componentes.entries()).sort((i,c)=>c[1]-i[1])[0]||["—",0];return{area:t.area,total:t.total,activos:t.activos,resueltos:t.resueltos,criticos:t.criticos,criticosActivos:t.criticosActivos,origenes:t.origenes,tasaResolucion:t.total?Math.round(t.resueltos/t.total*100):0,equiposCount:t.equipos.size,topEquipo:n[0],topEquipoN:n[1],topComponente:a[0],topComponenteN:a[1]}}).sort((t,n)=>n.total-t.total||n.activos-t.activos)}const Bt=["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];function Te(e){const o=String(e||"");return/^\d{4}-\d{2}/.test(o)?o.slice(0,7):""}function ie(e=6,o=null){const t=Array.isArray(o)?o:x,n=(document.getElementById("todayRefInput")||{}).value||b(),a=new Date(n+"T00:00:00"),i=isNaN(a.getTime())?new Date:a,c=[];for(let d=e-1;d>=0;d--){const u=new Date(i.getFullYear(),i.getMonth()-d,1),g=`${u.getFullYear()}-${String(u.getMonth()+1).padStart(2,"0")}`;c.push({key:g,label:Bt[u.getMonth()],year:u.getFullYear(),detectados:0,resueltos:0,activos:0,criticos:0})}const s=new Map(c.map(d=>[d.key,d]));for(const d of t){const u=s.get(Te(d.fechaDeteccion));if(u&&(u.detectados++,d.estado==="ACTIVO"&&u.activos++,d.severidad==="CRITICA"&&u.criticos++),d.estado==="RESUELTO"){const g=s.get(Te(d.fechaResuelto));g&&g.resueltos++}}return c}function Ie(e=x){const o=new Map;for(const t of e){const n=t.tecnica||"Sin técnica";o.has(n)||o.set(n,{tecnica:n,total:0,activos:0,resueltos:0,criticos:0,equipos:new Set});const a=o.get(n);a.total++,t.estado==="ACTIVO"?a.activos++:a.resueltos++,t.severidad==="CRITICA"&&a.criticos++,a.equipos.add(t.equipo)}return Array.from(o.values()).map(t=>({...t,equiposCount:t.equipos.size})).sort((t,n)=>n.total-t.total||n.activos-t.activos)}function Xe(e,o=96){const t=Math.max(1,...e.map(n=>Math.max(n.detectados,n.resueltos)));return`
    <div class="overflow-x-auto pb-1">
      <div class="flex items-end justify-between gap-2 min-w-max">
        ${e.map(n=>{const a=Math.round(n.detectados/t*o),i=Math.round(n.resueltos/t*o);return`
            <div class="flex-1 min-w-[54px] shrink-0 flex flex-col items-center justify-end gap-1.5 px-1">
              <div class="flex items-end justify-center gap-1" style="height:${o}px">
                <div class="w-2.5 sm:w-3 bg-sky-500 rounded-t" style="height:${a}px" title="${n.detectados} detectados"></div>
                <div class="w-2.5 sm:w-3 bg-emerald-500 rounded-t" style="height:${i}px" title="${n.resueltos} resueltos"></div>
              </div>
              <span class="block text-[10px] font-bold text-slate-600 mono whitespace-nowrap leading-none">${n.detectados} / ${n.resueltos}</span>
              <span class="block text-[10px] font-semibold text-slate-500 whitespace-nowrap leading-none">${p(n.label)}</span>
            </div>
          `}).join("")}
      </div>
    </div>
  `}function Lt(){const e=Z(),o=ne(),t=ie(o,e),n=document.getElementById("trendSubtitle");n&&(n.textContent=S==="ALL"?`Histórico completo (${o} mes${o===1?"":"es"}) — detectados vs. resueltos.`:`Hallazgos detectados vs. resueltos en los últimos ${o} meses.`);const a=document.getElementById("trendChart"),i=document.getElementById("trendSummary"),c=document.getElementById("techniqueSummary");if(!a||!i||!c)return;a.innerHTML=Xe(t);const s=t.reduce((f,l)=>f+l.detectados,0),d=t.reduce((f,l)=>f+l.resueltos,0),u=d-s,g=u>=0?"text-emerald-700":"text-rose-700";i.innerHTML=`
    <div class="rounded-lg bg-sky-50 border border-sky-200 py-2">
      <div class="text-lg font-extrabold text-sky-700 mono">${s}</div>
      <div class="text-[9px] uppercase font-semibold text-sky-700/80">Detectados (${o}M)</div>
    </div>
    <div class="rounded-lg bg-emerald-50 border border-emerald-200 py-2">
      <div class="text-lg font-extrabold text-emerald-700 mono">${d}</div>
      <div class="text-[9px] uppercase font-semibold text-emerald-700/80">Resueltos (${o}M)</div>
    </div>
    <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
      <div class="text-lg font-extrabold ${g} mono">${u>0?"+":""}${u}</div>
      <div class="text-[9px] uppercase font-semibold text-slate-500">Balance cierre</div>
    </div>
  `;const r=Ie(e);if(!r.length){c.innerHTML='<p class="text-xs text-slate-500 py-4 text-center">Sin hallazgos para analizar por técnica.</p>';return}const m=Math.max(1,...r.map(f=>f.total));c.innerHTML=r.map(f=>`
    <div>
      <div class="flex items-center justify-between gap-2 text-[11px]">
        <span class="font-semibold text-slate-700">${p(f.tecnica)}</span>
        <span class="mono text-slate-500">
          ${f.total} total · ${f.activos} activos${f.criticos?` · ${f.criticos} crít.`:""}
        </span>
      </div>
      <div class="h-2 mt-1 rounded-full bg-slate-100 overflow-hidden">
        <div class="h-full rounded-full bg-sky-500" style="width:${Math.round(f.total/m*100)}%"></div>
      </div>
    </div>
  `).join("")}function Ge(){Lt();const e=Z(),o=ae(e);document.getElementById("rankingTableBody").innerHTML=o.map((a,i)=>{const c=Object.entries(a.componentes).sort((u,g)=>g[1]-u[1]).map(([u,g])=>`<span class="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 mr-1 mb-1">${p(u)} (${g})</span>`).join(""),s=Object.entries(a.tecnicas).sort((u,g)=>g[1]-u[1]).map(([u,g])=>`${p(u)}: ${g}`).join(" · "),d=me(a.origenes);return`
      <tr class="hover:bg-slate-100">
        <td class="py-3 px-3 font-bold text-slate-500 mono">${i+1}</td>
        <td class="py-3 px-3 font-semibold text-slate-500 mono">${p(a.area)}</td>
        <td class="py-3 px-3 font-extrabold text-slate-900 mono">${p(a.equipo)}</td>
        <td class="py-3 px-3 text-center"><span class="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-bold mono">${a.total}</span></td>
        <td class="py-3 px-3 text-center"><span class="px-2 py-0.5 rounded bg-amber-100 text-amber-700 font-bold mono">${a.activos}</span></td>
        <td class="py-3 px-3 text-center"><span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold mono">${a.resueltos}</span></td>
        <td class="py-3 px-3">${c}</td>
        <td class="py-3 px-3 text-slate-500">${s}</td>
        <td class="py-3 px-3 text-slate-500 text-[11px]">${d||"—"}</td>
        <td class="py-3 px-3 text-right">
          <button onclick="openEquipmentHistory(${M(a.equipo)})" class="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-blue-700 font-semibold">
            Ver Historial
          </button>
        </td>
      </tr>
    `}).join("");const t=document.getElementById("areaSummaryGrid"),n=se(e);if(!n.length){t.innerHTML='<p class="col-span-full text-xs text-slate-500 py-4 text-center">Sin hallazgos registrados para el periodo seleccionado.</p>';return}t.innerHTML=n.map(a=>`
    <div onclick="openAreaDetail(${M(a.area)})" class="rounded-xl border border-slate-200 bg-white p-3 space-y-2 cursor-pointer hover:border-sky-400 hover:shadow-md transition">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-extrabold text-slate-900 mono">${p(a.area)}</span>
        <span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[11px] font-bold mono">${a.total}</span>
      </div>
      <div class="flex items-center gap-2 text-[10px] font-semibold">
        <span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">${a.activos} activos</span>
        <span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">${a.resueltos} resueltos</span>
        ${a.criticosActivos?`<span class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">${a.criticosActivos} crít.</span>`:""}
      </div>
      <div class="flex items-center gap-1.5">
        <div class="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
          <div class="h-full rounded-full bg-emerald-500" style="width:${a.tasaResolucion}%"></div>
        </div>
        <span class="text-[9px] mono text-slate-500">${a.tasaResolucion}%</span>
      </div>
      <div class="flex items-center justify-between text-[10px] text-slate-500">
        <span>${a.equiposCount} equipo(s)</span>
        <span class="text-sky-700 font-semibold">Ver detalle <i class="fa-solid fa-arrow-right text-[9px]"></i></span>
      </div>
    </div>
  `).join("")}function Ot(e){const o=e||"SIN ÁREA",t=Z().filter(l=>(l.area||"SIN ÁREA")===o),n=se(t)[0];if(!n)return;const a=ne(),i=S==="ALL"?`Histórico (${a} mes${a===1?"":"es"})`:`Últimos ${a} meses`,c=ie(a,t),s=ae(t),d=new Map;t.forEach(l=>{const v=l.componente||"General";d.has(v)||d.set(v,{total:0,activos:0});const E=d.get(v);E.total++,l.estado==="ACTIVO"&&E.activos++});const u=Array.from(d.entries()).sort((l,v)=>v[1].total-l[1].total).slice(0,8),g=je.filter(l=>n.origenes[l]).map(l=>`<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">${p(U(l))} · ${n.origenes[l]}</span>`).join("")||'<span class="text-[10px] text-slate-400">Sin datos de origen</span>',r=u.map(([l,v])=>`<span class="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[10px] font-semibold text-sky-700">${p(l)} · ${v.total}${v.activos?` (${v.activos} act.)`:""}</span>`).join("")||'<span class="text-[10px] text-slate-400">Sin componentes</span>',m=s.map(l=>{const v=Object.entries(l.componentes).sort((E,A)=>A[1]-E[1])[0]||["—",0];return`
      <tr class="hover:bg-slate-50">
        <td class="py-2 px-2.5">
          <button onclick="openEquipmentHistory(${M(l.equipo)})" class="font-bold text-slate-900 mono hover:text-blue-600">${p(l.equipo)}</button>
        </td>
        <td class="py-2 px-2.5 text-center mono font-bold text-slate-700">${l.total}</td>
        <td class="py-2 px-2.5 text-center mono text-amber-700">${l.activos}</td>
        <td class="py-2 px-2.5 text-center mono text-emerald-700">${l.resueltos}</td>
        <td class="py-2 px-2.5 text-center mono text-rose-700">${l.criticosActivos}</td>
        <td class="py-2 px-2.5 text-slate-600">${p(v[0])} <span class="text-slate-400">(${v[1]})</span></td>
        <td class="py-2 px-2.5 text-right">
          <button onclick="openEquipmentHistory(${M(l.equipo)})" class="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-blue-700 text-[10px] font-semibold">Historial</button>
        </td>
      </tr>
    `}).join(""),f=t.slice().sort((l,v)=>(v.fechaDeteccion||"").localeCompare(l.fechaDeteccion||"")).map(l=>{const v=l.estado==="ACTIVO"?'<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[9px] font-bold">ACTIVO</span>':'<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold">RESUELTO</span>',E=l.severidad==="CRITICA"?"🔴":l.severidad==="ALTA"?"🟠":"🟡";return`
        <div class="border border-slate-200 rounded-lg p-2.5 space-y-1 bg-white">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span class="font-bold text-slate-900 mono">${p(l.equipo)}</span>
            <div class="flex items-center gap-1.5">
              <span class="text-slate-500">${E}</span>
              ${v}
              <span class="text-[10px] text-slate-500 mono">${p(l.fechaDeteccion)}</span>
            </div>
          </div>
          <div class="text-[11px] text-slate-700"><strong>${p(l.componente)}</strong> · ${p(l.tecnica)}</div>
          <p class="text-[11px] text-slate-500 leading-relaxed">${p(l.descripcion)}</p>
          <div class="text-[10px] text-slate-400">Origen: ${p(U(l.origen||"TERRENO"))}${l.aviso?` · ${p(l.aviso)}`:""}</div>
        </div>
      `}).join("")||'<p class="text-xs text-slate-500 text-center py-3">Sin hallazgos en el periodo.</p>';document.getElementById("areaDetailTitle").textContent=`Área ${o}`,document.getElementById("areaDetailSub").textContent=`${n.total} hallazgo(s) · ${n.activos} activos · ${n.resueltos} resueltos · ${i}`,document.getElementById("areaDetailBody").innerHTML=`
    <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 text-center">
      <div class="rounded-lg bg-sky-50 border border-sky-200 py-2">
        <div class="text-lg font-extrabold text-sky-700 mono">${n.total}</div>
        <div class="text-[9px] uppercase font-semibold text-sky-700/80">Total</div>
      </div>
      <div class="rounded-lg bg-amber-50 border border-amber-200 py-2">
        <div class="text-lg font-extrabold text-amber-700 mono">${n.activos}</div>
        <div class="text-[9px] uppercase font-semibold text-amber-700/80">Activos</div>
      </div>
      <div class="rounded-lg bg-emerald-50 border border-emerald-200 py-2">
        <div class="text-lg font-extrabold text-emerald-700 mono">${n.resueltos}</div>
        <div class="text-[9px] uppercase font-semibold text-emerald-700/80">Resueltos</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-lg font-extrabold text-slate-700 mono">${n.tasaResolucion}%</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Resolución</div>
      </div>
      <div class="rounded-lg bg-rose-50 border border-rose-200 py-2">
        <div class="text-lg font-extrabold text-rose-700 mono">${n.criticosActivos}</div>
        <div class="text-[9px] uppercase font-semibold text-rose-700/80">Crít. activos</div>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 py-2">
        <div class="text-lg font-extrabold text-slate-700 mono">${n.equiposCount}</div>
        <div class="text-[9px] uppercase font-semibold text-slate-500">Equipos</div>
      </div>
    </div>

    <div>
      <div class="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-1">
        <span>Resolución del área</span>
        <span class="mono text-slate-700">${n.tasaResolucion}%</span>
      </div>
      <div class="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div class="h-full rounded-full bg-emerald-500" style="width:${n.tasaResolucion}%"></div>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div class="rounded-xl border border-slate-200 p-3">
        <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-2">Tendencia ${a}M</div>
        ${Xe(c,90)}
      </div>
      <div class="rounded-xl border border-slate-200 p-3 space-y-3">
        <div>
          <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1.5">Origen</div>
          <div class="flex flex-wrap gap-1.5">${g}</div>
        </div>
        <div>
          <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-1.5">Componentes recurrentes</div>
          <div class="flex flex-wrap gap-1.5">${r}</div>
        </div>
        <div class="text-[11px] text-slate-600 border-t border-slate-200 pt-2 space-y-1">
          <div><strong>Equipo con más fallas:</strong> <span class="mono font-bold text-slate-900">${p(n.topEquipo)}</span> <span class="text-slate-400">(${n.topEquipoN})</span></div>
          <div><strong>Componente más recurrente:</strong> ${p(n.topComponente)} <span class="text-slate-400">(${n.topComponenteN})</span></div>
          <div><strong>Críticos históricos:</strong> ${n.criticos}</div>
        </div>
      </div>
    </div>

    <div>
      <h4 class="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">Equipos del área</h4>
      <div class="overflow-x-auto border border-slate-200 rounded-xl">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th class="py-2 px-2.5">Equipo</th>
              <th class="py-2 px-2.5 text-center">Total</th>
              <th class="py-2 px-2.5 text-center">Activos</th>
              <th class="py-2 px-2.5 text-center">Resueltos</th>
              <th class="py-2 px-2.5 text-center">Crít. act.</th>
              <th class="py-2 px-2.5">Componente principal</th>
              <th class="py-2 px-2.5 text-right">Acción</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">${m||'<tr><td colspan="7" class="py-3 text-center text-slate-500">Sin equipos.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div>
      <h4 class="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">Hallazgos del área</h4>
      <div class="space-y-1.5 max-h-72 overflow-y-auto pr-1">${f}</div>
    </div>
  `,document.getElementById("areaDetailModal").classList.remove("hidden")}function Dt(){if(!Ee("crear un nuevo hallazgo"))return;G=null,V="",C=[];const e=document.getElementById("todayRefInput").value||b();document.getElementById("findingModalTitle").innerHTML='<i class="fa-solid fa-camera text-blue-700"></i><span>Registrar Nuevo Hallazgo</span>',document.getElementById("fEquipo").value="",document.getElementById("fArea").value="",document.getElementById("fComponente").value="",document.getElementById("fTecnica").value="Vibraciones",document.getElementById("fOrigen").value="TERRENO",document.getElementById("fSyncCiclos").checked=!0,document.getElementById("fSeveridad").value="ALTA",document.getElementById("fAviso").value="",document.getElementById("fFechaDeteccion").value=e,document.getElementById("fFreqDias").value=Ae("ALTA"),re(),document.getElementById("fDescripcion").value="",document.getElementById("fAccion").value="",Ye(),document.getElementById("findingModal").classList.remove("hidden")}function We(e){if(!Ee("editar hallazgos"))return;const o=x.find(t=>t.id===e);o&&(window.MonconUI&&typeof window.MonconUI.marcarEdicion=="function"&&window.MonconUI.marcarEdicion(`${o.id} (${o.equipo})`),G=e,V=o.foto||"",C=Array.isArray(o.adjuntos)?o.adjuntos.map((t,n)=>({id:t.id||`existing_${n}_${Date.now()}`,tipo:t.tipo==="video"?"video":"image",existingUrl:t.url||"",thumbDataUrl:t.thumbUrl||(t.tipo!=="video"?t.url:""),previewUrl:t.thumbUrl||t.url||"",mimeType:t.mimeType||(t.tipo==="video"?"video/mp4":"image/jpeg"),sizeBytes:t.sizeBytes||0,name:t.name||(t.tipo==="video"?"Video":"Foto")})):o.foto?[{id:`legacy_${Date.now()}`,tipo:"image",existingUrl:o.foto,thumbDataUrl:o.foto,previewUrl:o.foto,mimeType:"image/jpeg",sizeBytes:0,name:"Foto actual"}]:[],document.getElementById("findingModalTitle").innerHTML=`<i class="fa-solid fa-pen text-blue-700"></i><span>Editar Hallazgo · ${p(o.equipo)}</span>`,document.getElementById("fEquipo").value=o.equipo,document.getElementById("fArea").value=o.area,document.getElementById("fComponente").value=o.componente,document.getElementById("fTecnica").value=o.tecnica,document.getElementById("fOrigen").value=o.origen||"TERRENO",document.getElementById("fSyncCiclos").checked=o.syncCiclos!==!1,document.getElementById("fSeveridad").value=o.severidad,document.getElementById("fAviso").value=o.aviso||"",document.getElementById("fFechaDeteccion").value=o.fechaDeteccion,document.getElementById("fFreqDias").value=o.freqDias||7,document.getElementById("fProximoSeg").value=o.proximoSeg||"",document.getElementById("fDescripcion").value=o.descripcion,document.getElementById("fAccion").value=o.accion||"",ce(),document.getElementById("findingModal").classList.remove("hidden"))}function qt(e){document.getElementById("fFreqDias").value=e,re()}function Nt(){const e=document.getElementById("fSeveridad").value;document.getElementById("fFreqDias").value=Ae(e),re()}function re(){const e=document.getElementById("fFechaDeteccion").value||b(),o=Math.max(1,Math.min(365,parseInt(document.getElementById("fFreqDias").value,10)||7));document.getElementById("fProximoSeg").value=T(e,o)}function Je(e){return e?e<1024*1024?`${Math.max(1,Math.round(e/1024))} KB`:`${(e/(1024*1024)).toFixed(1)} MB`:""}function _t(e){return new Promise((o,t)=>{const n=URL.createObjectURL(e),a=new Image;a.onload=()=>{URL.revokeObjectURL(n);const c=Math.min(1,960/Math.max(a.naturalWidth||1,a.naturalHeight||1)),s=document.createElement("canvas");s.width=Math.max(1,Math.round(a.naturalWidth*c)),s.height=Math.max(1,Math.round(a.naturalHeight*c)),s.getContext("2d").drawImage(a,0,0,s.width,s.height);let u=.62,g=s.toDataURL("image/jpeg",u);for(;g.length>14e4&&u>.42;)u-=.06,g=s.toDataURL("image/jpeg",u);const r=Math.min(1,320/Math.max(a.naturalWidth||1,a.naturalHeight||1)),m=document.createElement("canvas");m.width=Math.max(1,Math.round(a.naturalWidth*r)),m.height=Math.max(1,Math.round(a.naturalHeight*r)),m.getContext("2d").drawImage(a,0,0,m.width,m.height);const f=m.toDataURL("image/jpeg",.58);s.toBlob(l=>{o({id:`img_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,tipo:"image",blob:l||null,dataUrl:g,thumbDataUrl:f,previewUrl:f,mimeType:"image/jpeg",sizeBytes:l?l.size:Math.round(g.length*.75),name:e.name||"foto.jpg"})},"image/jpeg",u)},a.onerror=()=>{URL.revokeObjectURL(n),t(new Error(`No se pudo leer la imagen ${e.name}`))},a.src=n})}function Ft(e){return new Promise((o,t)=>{if(e.size>ft){t(new Error(`El video "${e.name}" pesa ${Je(e.size)} y supera el máximo de 15 MB para no saturar el sistema.`));return}const n=URL.createObjectURL(e),a=document.createElement("video");a.preload="metadata",a.muted=!0,a.playsInline=!0,a.onloadedmetadata=()=>{if(Number.isFinite(a.duration)&&a.duration>ve){URL.revokeObjectURL(n),t(new Error(`El video "${e.name}" dura ${Math.round(a.duration)} s (máximo ${ve} s).`));return}a.currentTime=Math.min(.4,Math.max(0,(a.duration||0)*.1))},a.onseeked=()=>{let i="";try{const c=a.videoWidth||320,s=a.videoHeight||180,d=Math.min(1,320/Math.max(c,s)),u=document.createElement("canvas");u.width=Math.max(1,Math.round(c*d)),u.height=Math.max(1,Math.round(s*d)),u.getContext("2d").drawImage(a,0,0,u.width,u.height),i=u.toDataURL("image/jpeg",.58)}catch{}URL.revokeObjectURL(n),o({id:`vid_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,tipo:"video",blob:e,thumbDataUrl:i,previewUrl:i,mimeType:e.type||"video/mp4",sizeBytes:e.size,name:e.name||"video.mp4"})},a.onerror=()=>{URL.revokeObjectURL(n),t(new Error(`Formato de video no compatible (${e.name}).`))},a.src=n})}function ce(){const e=document.getElementById("fPhotoPreviewBox"),o=document.getElementById("fMediaPreviewList"),t=document.getElementById("fMediaCountLabel");if(t&&(t.textContent=`${C.length} / ${xe} archivos · Fotos comprimidas automáticamente (máx. 960 px) · Videos máx. 15 MB / ${ve} s.`),!e||!o)return;if(!C.length){e.classList.add("hidden"),o.innerHTML="",V="";return}e.classList.remove("hidden");const n=C.find(a=>a.thumbDataUrl||a.dataUrl||a.existingUrl);V=n?n.thumbDataUrl||n.dataUrl||n.existingUrl:"",o.innerHTML=C.map((a,i)=>`
    <div class="relative rounded-lg overflow-hidden border border-slate-300 bg-slate-900/90 h-24">
      ${a.previewUrl?`<img src="${p(a.previewUrl)}" alt="Evidencia ${i+1}" class="w-full h-full object-cover" />`:'<div class="w-full h-full flex items-center justify-center text-slate-300 text-xs"><i class="fa-solid fa-film text-lg"></i></div>'}
      <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-white text-[9px] font-bold mono">
        ${a.tipo==="video"?"VIDEO":"FOTO"}${a.sizeBytes?` · ${Je(a.sizeBytes)}`:""}
      </span>
      <button type="button" onclick="removeMediaItem(${i})" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow" title="Quitar archivo">×</button>
    </div>
  `).join("")}function kt(e){C.splice(e,1),ce()}async function Ut(e){const o=Array.from(e.target&&e.target.files||[]);if(o.length){for(const t of o){if(C.length>=xe){h(`Máximo ${xe} archivos (fotos/videos) por hallazgo para no saturar.`);break}try{if(t.type&&t.type.startsWith("video/")){const n=await Ft(t);C.push(n)}else if(t.type&&t.type.startsWith("image/")){const n=await _t(t);C.push(n)}else h(`Tipo de archivo no soportado: ${t.name}`)}catch(n){h(n.message||`Error procesando ${t.name}`)}}e.target.value="",ce()}}function Ye(){V="",C=[];const e=document.getElementById("fPhotoInput");e&&(e.value=""),ce()}async function jt(e,o){const t=[];for(const n of C){if(n.existingUrl){t.push({id:n.id,tipo:n.tipo,url:n.existingUrl,thumbUrl:n.thumbDataUrl||"",mimeType:n.mimeType,sizeBytes:n.sizeBytes||0,name:n.name||""});continue}if(!n.blob){n.dataUrl&&t.push({id:n.id,tipo:"image",url:n.dataUrl,thumbUrl:n.thumbDataUrl||n.dataUrl,mimeType:"image/jpeg",sizeBytes:n.sizeBytes||0,name:n.name||""});continue}try{const a=n.tipo==="video"?n.name&&n.name.split(".").pop()||"mp4":"jpg",i=`hallazgos_media/${e}/${o}/${n.id}.${a}`,c=qe(De,i);await new Promise((d,u)=>{Ne(c,n.blob,{contentType:n.mimeType}).on("state_changed",null,u,d)});const s=await _e(c);t.push({id:n.id,tipo:n.tipo,url:s,thumbUrl:n.thumbDataUrl||(n.tipo==="image"?s:""),mimeType:n.mimeType,sizeBytes:n.sizeBytes||0,name:n.name||""})}catch(a){console.warn("Error subiendo archivo a Storage:",a),n.tipo==="image"&&n.dataUrl?t.push({id:n.id,tipo:"image",url:n.dataUrl,thumbUrl:n.thumbDataUrl||n.dataUrl,mimeType:"image/jpeg",sizeBytes:n.sizeBytes||0,name:n.name||""}):h(`No se pudo subir el video "${n.name}" a Storage: ${a.message}`)}}return t}async function zt(){if(!Ee("guardar hallazgos"))return;const e=document.getElementById("fEquipo").value.trim().toUpperCase(),o=document.getElementById("fArea").value.trim().toUpperCase()||"PLANTA",t=document.getElementById("fComponente").value.trim()||"General",n=document.getElementById("fTecnica").value,a=document.getElementById("fOrigen").value||"TERRENO",i=document.getElementById("fSyncCiclos").checked,c=document.getElementById("fSeveridad").value,s=document.getElementById("fAviso").value.trim(),d=document.getElementById("fFechaDeteccion").value||b(),u=Math.max(1,Math.min(365,parseInt(document.getElementById("fFreqDias").value,10)||7)),g=document.getElementById("fProximoSeg").value||T(d,u),r=document.getElementById("fDescripcion").value.trim(),m=document.getElementById("fAccion").value.trim();if(!O(e)){h("El Código de Equipo debe tener el formato MH + números (ej. MH2702, MH27100A).");return}if(!r){h("Por favor ingresa la Descripción del Hallazgo.");return}const f=G||"H-"+Date.now(),l=C.length?await jt(e,f):[],v=l[0]&&(l[0].thumbUrl||l[0].url)||V||"";let E=[e];if(G){const A=x.findIndex($=>$.id===G);if(A!==-1){const $=x[A].equipo;x[A]={...x[A],equipo:e,area:o,componente:t,tecnica:n,origen:a,syncCiclos:i,severidad:c,aviso:s,fechaDeteccion:d,freqDias:u,proximoSeg:g,descripcion:r,accion:m,foto:v,adjuntos:l},E=[$,e]}}else x.unshift({id:f,equipo:e,area:o,componente:t,tecnica:n,origen:a,syncCiclos:i,severidad:c,aviso:s,fechaDeteccion:d,freqDias:u,proximoSeg:g,descripcion:r,accion:m,foto:v,adjuntos:l,estado:"ACTIVO",fechaResuelto:"",notaCierre:"",seguimientos:[]});D(),Q(),B("findingModal"),y(),await q(E),N(i?`Hallazgo guardado. ${e} sincronizado con Control de Ciclos cada ${u} días.`:"Hallazgo guardado sin seguimiento automático en Ciclos.")}function Qe(e){const o=x.find(a=>a.id===e);if(!o)return;ee=e;const t=document.getElementById("todayRefInput").value||b(),n=Math.max(1,Math.min(365,Number(o.freqDias)||7));document.getElementById("followupSubtitle").textContent=`${o.equipo} (${o.area}) · ${o.componente} · frecuencia ${n}D · ${L(o).length} seguimiento(s) previos`,document.getElementById("fuFecha").value=t,document.getElementById("fuProxima").value=T(t,n),document.getElementById("fuNota").value="",document.getElementById("followupModal").classList.remove("hidden")}function Pt(){const e=x.find(n=>n.id===ee),o=document.getElementById("fuFecha").value||b(),t=Math.max(1,Math.min(365,Number(e&&e.freqDias)||7));document.getElementById("fuProxima").value=T(o,t)}async function Vt(){if(!ee)return;const e=x.find(i=>i.id===ee);if(!e)return;const o=document.getElementById("fuFecha").value||b(),t=document.getElementById("fuNota").value.trim();if(!t){h("Ingresa la observación del seguimiento para guardarla en la memoria del hallazgo.");return}const n=Math.max(1,Math.min(365,Number(e.freqDias)||7)),a=document.getElementById("fuProxima").value||T(o,n);e.seguimientos=[...L(e),{fecha:o,nota:t,proximo:a}],e.proximoSeg=a,D(),B("followupModal"),y(),await q([e.equipo]),N(`Seguimiento guardado para ${e.equipo}. Próximo control: ${a}.`)}async function Ze(e){const o=x.findIndex(c=>c.id===e);if(o===-1)return;const t=x[o],n=document.getElementById("todayRefInput").value||b(),a=Math.max(1,Math.min(365,Number(t.freqDias)||7)),i=T(n,a);t.proximoSeg=i,t.seguimientos=[...L(t),{fecha:n,nota:"Control realizado sin observaciones nuevas; se reprograma el seguimiento.",proximo:i,auto:!0}],D(),y(),await q([t.equipo]),N(`Seguimiento reprogramado: ${t.equipo} → ${i}.`)}async function q(e){const o=[...new Set((e||[]).filter(Boolean).map(t=>String(t).trim().toUpperCase()))];for(const t of o)if(O(t))try{await Xt(t)}catch(n){console.error("Error sincronizando con Control de Ciclos:",t,n),N(`No se pudo sincronizar ${t} con Control de Ciclos: ${n.message}`,!0)}}async function Xt(e){const o=x.filter(n=>n.equipo===e&&n.estado==="ACTIVO"&&n.syncCiclos!==!1),t=j[e]||{};if(o.length){const n={CRITICA:0,ALTA:1,MEDIA:2},a=o.slice().sort((r,m)=>(n[r.severidad]??3)-(n[m.severidad]??3)||(Number(r.freqDias)||7)-(Number(m.freqDias)||7)||String(m.fechaDeteccion||"").localeCompare(String(r.fechaDeteccion||"")))[0],i=Math.min(...o.map(r=>Math.max(1,Math.min(365,Number(r.freqDias)||7)))),c=Re(a),s=c?c.nota:a.descripcion,u=`${o.length>1?`[${o.length} hallazgos] `:""}${a.componente}: ${s||"Seguimiento de hallazgo"}`.slice(0,180),g={cycleDays:i,note:u,findingId:a.id,findingSince:a.fechaDeteccion||"",findingCount:o.length};await k(H(w,`${ge}/${e}`),g),j[e]={...j[e]||{},...g};return}if(t.findingId){const n={cycleDays:30,note:"",findingId:null,findingSince:null,findingCount:null};await k(H(w,`${ge}/${e}`),n),j[e]={...j[e]||{},...n}}}function Ke(e){const o=x.find(t=>t.id===e);o&&(fe=e,document.getElementById("resolveSubtitle").textContent=`Equipo ${o.equipo} (${o.area}) · ${o.componente}: "${o.descripcion}"`,document.getElementById("rFechaSolucion").value=document.getElementById("todayRefInput").value||b(),document.getElementById("rNotaCierre").value="",document.getElementById("resolveModal").classList.remove("hidden"))}async function Gt(){if(!fe)return;const e=document.getElementById("rFechaSolucion").value||b(),o=document.getElementById("rNotaCierre").value.trim()||"Condición normalizada y verificada en terreno.",t=x.findIndex(a=>a.id===fe),n=t!==-1?x[t].equipo:"";t!==-1&&(x[t].estado="RESUELTO",x[t].fechaResuelto=e,x[t].notaCierre=o),D(),B("resolveModal"),y(),await q([n]),N(`${n} resuelto y enviado al histórico. Seguimiento de Ciclos actualizado.`)}async function et(e){if(!await window.MonconUI.confirm({title:"Reabrir condición",message:"La condición volverá a la lista de Hallazgos Activos y su equipo regresará al seguimiento de Ciclos.",confirmText:"Reabrir",icon:"fa-rotate-left"}))return;const t=x.findIndex(a=>a.id===e),n=t!==-1?x[t].equipo:"";t!==-1&&(x[t].estado="ACTIVO",x[t].fechaResuelto="",x[t].notaCierre=""),D(),y(),await q([n]),N(`Hallazgo reabierto. ${n} vuelve al seguimiento activo de Ciclos.`)}async function Wt(e){if(!await window.MonconUI.confirm({title:"Eliminar del historial",message:"El registro se eliminará de forma permanente del historial. Esta acción no se puede deshacer.",confirmText:"Eliminar",tone:"danger"}))return;const t=x.find(a=>a.id===e),n=t?t.equipo:"";x=x.filter(a=>a.id!==e),D(),y(),await q([n])}function Jt(e){const o=x.find(t=>t.id===e);!o||!o.foto||(document.getElementById("pvTitle").textContent=`${o.equipo} (${o.area}) · ${o.componente} · ${o.fechaDeteccion}`,document.getElementById("pvImg").src=o.foto,document.getElementById("pvDesc").textContent=o.descripcion,document.getElementById("photoViewerModal").classList.remove("hidden"))}function Yt(e){const o=x.filter(t=>t.equipo===e).sort((t,n)=>(n.fechaDeteccion||"").localeCompare(t.fechaDeteccion||""));document.getElementById("eqHistTitle").textContent=`Historial Completo de Hallazgos · ${e}`,document.getElementById("eqHistSub").textContent=`${o.length} eventos registrados (${o.filter(t=>t.estado==="ACTIVO").length} activos, ${o.filter(t=>t.estado==="RESUELTO").length} resueltos)`,document.getElementById("eqHistList").innerHTML=o.map(t=>`
    <div class="bg-white/90 border ${t.estado==="ACTIVO"?"border-amber-300":"border-emerald-200"} rounded-xl p-3.5 flex gap-3.5 items-start">
      ${t.foto?`<img src="${p(t.foto)}" loading="lazy" decoding="async" onclick="openPhotoViewer(${M(t.id)})" class="w-20 h-20 object-cover rounded-lg border border-slate-200 cursor-pointer flex-shrink-0" />`:""}
      <div class="flex-1 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-xs text-amber-700">${p(t.componente)} · ${p(t.tecnica)}</span>
          ${t.estado==="ACTIVO"?'<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold">ACTIVO</span>':`<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">RESUELTO (${p(t.fechaResuelto)})</span>`}
        </div>
        <p class="text-xs text-slate-700">${p(t.descripcion)}</p>
        ${t.notaCierre?`<p class="text-[11px] text-emerald-700"><strong>Solución:</strong> ${p(t.notaCierre)}</p>`:""}
        ${L(t).length?`
          <div class="mt-1 border-l-2 border-sky-200 pl-2.5 space-y-1">
            <div class="text-[10px] uppercase tracking-wider text-sky-700 font-bold">Memoria de seguimiento</div>
            ${L(t).slice().sort((n,a)=>String(n.fecha||"").localeCompare(String(a.fecha||""))).map(n=>`
              <div class="text-[10px] text-slate-600">
                <span class="font-bold text-slate-700 mono">${p(n.fecha)}</span>
                <span class="mx-1">·</span>${p(n.nota)}
                ${n.proximo?`<span class="text-slate-400">(próx. ${p(n.proximo)})</span>`:""}
              </div>
            `).join("")}
          </div>
        `:""}
        <div class="text-[10px] text-slate-500 mono">Detectado: ${p(t.fechaDeteccion)} · Origen: ${p(U(t.origen||"TERRENO"))} ${t.aviso?`· ${p(t.aviso)}`:""}</div>
      </div>
    </div>
  `).join(""),document.getElementById("eqHistModal").classList.remove("hidden")}async function Qt(){try{await he()}catch{h("No se pudo cargar la librería Excel. Revisa la conexión a Internet.");return}const e=b(),o=T(e,7),t=T(e,-13),n=T(e,-6),a=T(e,-2),i=[["Area","Equipo","Componente","Tecnica","Origen","Severidad","Aviso_SAP","Fecha_Deteccion","Frecuencia_Dias","Proximo_Seguimiento","Descripcion","Accion_Recomendada","Estado","Fecha_Resuelto","Nota_Cierre"],["AR52","MH2709","Polea Motriz P1","Termografía","TERRENO","ALTA","A1 15984200",e,7,o,"Temperatura 68 °C en descanso lado libre","Verificar lubricación y controlar en 7 días","ACTIVO","",""],["AR61","MH2783","Polea Deflectora P4","Ultrasonido / END","PLATAFORMA","CRITICA","A1 15984205",t,7,n,"Fisura en soldadura de disco","Cambio de polea ejecutado en parada","RESUELTO",a,"Polea reemplazada, sin indicaciones END"]],c=XLSX.utils.book_new(),s=XLSX.utils.aoa_to_sheet(i);XLSX.utils.book_append_sheet(c,s,"Hallazgos_MONCON"),XLSX.writeFile(c,"Formato_Carga_Hallazgos_MONCON.xlsx")}function Be(e){const o=(...A)=>{for(const $ of A)if(e&&e[$]!==void 0&&e[$]!==null&&e[$]!=="")return e[$];return""},t=String(o("equipo","Equipo")||"").trim().toUpperCase(),n=String(o("severidad","Severidad")||"ALTA").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""),a=["CRITICA","ALTA","MEDIA"].includes(n)?n:"ALTA",i=X(o("fechaDeteccion","Fecha_Deteccion","fecha_deteccion"))||b(),c=parseInt(o("freqDias","Frecuencia_Dias","frecuencia_dias"),10),s=Math.max(1,Math.min(365,c||Ae(a))),d=X(o("proximoSeg","Proximo_Seguimiento","proximo_seguimiento"))||T(i,s),g=String(o("estado","Estado")||"ACTIVO").trim().toUpperCase()==="RESUELTO"?"RESUELTO":"ACTIVO",r=String(o("foto","Foto")||"").trim(),m=/^data:image\/(jpeg|png|webp);base64,/i.test(r)||/^https?:\/\//i.test(r)?r:"",f=String(o("origen","Origen")||"TERRENO").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");let l="TERRENO";f.startsWith("PLATAFORMA")||f.includes("ANALISIS")?l="PLATAFORMA":f.startsWith("SAP")||f.includes("AVISO")?l="SAP":(f.startsWith("EXTERNO")||f.includes("REPORTE"))&&(l="EXTERNO");const E=(Array.isArray(e.seguimientos)?e.seguimientos:[]).filter(A=>A&&typeof A=="object"&&String(A.nota||"").trim()).map(A=>({fecha:X(A.fecha)||b(),nota:String(A.nota||"").trim(),proximo:X(A.proximo),auto:!!A.auto}));return{id:String(o("id","ID")||"").trim(),area:String(o("area","Area")||P[t]||"PLANTA").trim().toUpperCase(),equipo:t,componente:String(o("componente","Componente")||"General").trim(),tecnica:String(o("tecnica","Tecnica","Técnica")||"Inspección Visual / Mecánica").trim(),origen:l,syncCiclos:e.syncCiclos!==!1,seguimientos:E,severidad:a,aviso:String(o("aviso","Aviso_SAP","aviso_sap")||"").trim(),fechaDeteccion:i,freqDias:s,proximoSeg:d,descripcion:String(o("descripcion","Descripcion")||"").trim(),accion:String(o("accion","Accion_Recomendada","accion_recomendada")||"").trim(),foto:m,estado:g,fechaResuelto:X(o("fechaResuelto","Fecha_Resuelto","fecha_resuelto")),notaCierre:String(o("notaCierre","Nota_Cierre","nota_cierre")||"").trim()}}function Zt(e){const o=e.target.files[0];if(o){if(o.name.endsWith(".json")){const t=new FileReader;t.onload=async function(n){try{const a=JSON.parse(n.target.result),i=Array.isArray(a)?a:a&&Array.isArray(a.findings)?a.findings:null;if(!i){h('El JSON debe contener un arreglo de hallazgos (o { "findings": [...] }).');return}const c=new Set(x.map(g=>g.id)),s=new Set;let d=0,u=0;i.forEach((g,r)=>{if(!g||typeof g!="object"){u++;return}const m=Be(g);if(!O(m.equipo)||!m.descripcion){u++;return}if(m.id||(m.id="H-IMP-"+Date.now()+"-"+r),c.has(m.id)){u++;return}c.add(m.id),x.push(m),s.add(m.equipo),d++}),D(),Q(),y(),await q([...s]),h(`Respaldo JSON importado: ${d} nuevos, ${u} omitidos (sin MH, sin descripción o duplicados).`)}catch(a){h("Error al leer JSON: "+a.message)}},t.readAsText(o)}else{const t=new FileReader;t.onload=async function(n){try{const a=new Uint8Array(n.target.result);await he();const i=XLSX.read(a,{type:"array",cellDates:!0}),c=i.Sheets[i.SheetNames[0]],s=XLSX.utils.sheet_to_json(c,{defval:""}),d=new Set;let u=0,g=0;s.forEach((r,m)=>{const f=String(r.Equipo||r.equipo||"").trim().toUpperCase(),l=String(r.Descripcion||r.descripcion||"").trim();if(!O(f)||!l){g++;return}const v=Be({equipo:f,area:r.Area||r.area,componente:r.Componente||r.componente,tecnica:r.Tecnica||r.tecnica,origen:r.Origen||r.origen,severidad:r.Severidad||r.severidad,aviso:r.Aviso_SAP||r.aviso_sap,fechaDeteccion:r.Fecha_Deteccion||r.fecha_deteccion,freqDias:r.Frecuencia_Dias||r.frecuencia_dias,proximoSeg:r.Proximo_Seguimiento||r.proximo_seguimiento,descripcion:l,accion:r.Accion_Recomendada||r.accion_recomendada,estado:r.Estado||r.estado,fechaResuelto:r.Fecha_Resuelto||r.fecha_resuelto,notaCierre:r.Nota_Cierre||r.nota_cierre}),E=`${v.equipo}|${v.fechaDeteccion}|${v.descripcion}`;if(x.some($=>`${$.equipo}|${$.fechaDeteccion}|${$.descripcion}`===E)){g++;return}v.id="H-XLS-"+Date.now()+"-"+m,x.unshift(v),d.add(v.equipo),u++}),D(),Q(),y(),await q([...d]),h(`Excel importado: ${u} nuevos, ${g} omitidos (sin MH, sin descripción o duplicados).`)}catch(a){h("Error al leer Excel: "+a.message)}},t.readAsArrayBuffer(o)}e.target.value=""}}function X(e){if(!e)return"";if(e instanceof Date&&!isNaN(e))return J(e);if(typeof e=="number"&&isFinite(e)){const n=new Date(1899,11,30);return n.setDate(n.getDate()+Math.floor(e)),J(n)}const o=String(e).trim();if(/^\d{4}-\d{2}-\d{2}/.test(o))return o.slice(0,10);const t=o.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);if(t){const n=parseInt(t[1],10),a=parseInt(t[2],10);let i=n,c=a;return n>12?(i=n,c=a):a>12&&(i=a,c=n),`${t[3].length===2?"20"+t[3]:t[3]}-${String(c).padStart(2,"0")}-${String(i).padStart(2,"0")}`}return""}async function Kt(){const e=document.getElementById("historicoTableBody"),o=e.closest("table"),t=Array.from(o.querySelectorAll("thead th")).map(m=>m.textContent.replace(/\s+/g," ").trim()),n=t.map((m,f)=>/acci/i.test(m)?-1:f).filter(m=>m>=0),a=Array.from(e.querySelectorAll("tr")).map(m=>Array.from(m.querySelectorAll("td")).map(f=>f.textContent.replace(/\s+/g," ").trim())).filter(m=>m.length===t.length).map(m=>n.map(f=>m[f]||"—")),i=new Date,c=String(i.getDate()).padStart(2,"0"),s=String(i.getMonth()+1).padStart(2,"0"),d=String(i.getFullYear()).slice(-2),u=`${c}-${s}-${d}`,g=m=>document.getElementById(m)?document.getElementById(m).textContent.trim():"—",r=Number(g("kpiCriticos"))||0;await rt({title:"Registro de Hallazgos",subtitle:"Histórico de condiciones y seguimiento",reference:`HAL-${c}${s}${d}`,status:{text:r>0?`${r} CRÍTICO(S) ACTIVO(S)`:"SIN CRÍTICOS",tone:r>0?"critical":"normal"},meta:[{label:"Fecha de emisión",value:u},{label:"Registros en tabla",value:String(a.length)}],kpis:[{label:"Activos",value:g("kpiActivos"),tone:"navy"},{label:"Críticos",value:g("kpiCriticos"),tone:"critical"},{label:"Seguimiento vencido",value:g("kpiSegVencido"),tone:"warning"},{label:"Resueltos",value:g("kpiResueltos"),tone:"normal"}],sections:[{heading:"Histórico de hallazgos",table:{headers:n.map(m=>t[m]),rows:a}}],fileName:`Hallazgos_${u}.pdf`})}window.exportPdfReport=Kt;async function eo(){try{await he()}catch{h("No se pudo cargar la librería Excel. Revisa la conexión a Internet.");return}const e=Z(),o=e.map(s=>{const d=Re(s);return{Area:s.area,Equipo:s.equipo,Componente:s.componente,Tecnica:s.tecnica,Origen:U(s.origen||"TERRENO"),Severidad:s.severidad,Aviso_SAP:s.aviso,Fecha_Deteccion:s.fechaDeteccion,Frecuencia_Dias:s.freqDias,Proximo_Seguimiento:s.proximoSeg,Descripcion:s.descripcion,Accion_Recomendada:s.accion,Estado:s.estado,Fecha_Resuelto:s.fechaResuelto,Nota_Cierre:s.notaCierre,N_Seguimientos:L(s).length,Ultimo_Seguimiento:d?`${d.fecha}: ${d.nota}`:""}}),t=se(e).map(s=>({Area:s.area,Total_Hallazgos:s.total,Activos:s.activos,Resueltos:s.resueltos,Tasa_Resolucion_pct:s.tasaResolucion,Criticos_Historicos:s.criticos,Criticos_Activos:s.criticosActivos,Origen_Terreno:s.origenes.TERRENO,Origen_Plataforma:s.origenes.PLATAFORMA,Origen_SAP:s.origenes.SAP,Origen_Externo:s.origenes.EXTERNO,Equipos_Afectados:s.equiposCount,Equipo_Mas_Fallas:s.topEquipo,Fallas_Equipo:s.topEquipoN,Componente_Mas_Recurrente:s.topComponente,Fallas_Componente:s.topComponenteN})),n=ae(e).map(s=>{const d=Object.entries(s.componentes).sort((g,r)=>r[1]-g[1])[0]||["—",0],u=Object.entries(s.tecnicas).sort((g,r)=>r[1]-g[1])[0]||["—",0];return{Area:s.area,Equipo:s.equipo,Total_Hallazgos:s.total,Activos:s.activos,Resueltos:s.resueltos,Tasa_Resolucion_pct:s.tasaResolucion,Criticos_Historicos:s.criticos,Criticos_Activos:s.criticosActivos,Origen_Terreno:s.origenes.TERRENO,Origen_Plataforma:s.origenes.PLATAFORMA,Origen_SAP:s.origenes.SAP,Origen_Externo:s.origenes.EXTERNO,Componente_Principal:d[0],Fallas_Componente:d[1],Tecnica_Principal:u[0],Fallas_Tecnica:u[1],Ultimo_Hallazgo:s.ultimo}}),a=ie(ne(),e).map(s=>({Mes:s.key,Etiqueta:s.label,Detectados:s.detectados,Resueltos:s.resueltos,Activos:s.activos,Criticos:s.criticos,Balance:s.resueltos-s.detectados})),i=Ie(e).map(s=>({Tecnica:s.tecnica,Total_Hallazgos:s.total,Activos:s.activos,Resueltos:s.resueltos,Criticos:s.criticos,Equipos_Afectados:s.equiposCount})),c=XLSX.utils.book_new();XLSX.utils.book_append_sheet(c,XLSX.utils.json_to_sheet(o),"Bitacora_Hallazgos"),XLSX.utils.book_append_sheet(c,XLSX.utils.json_to_sheet(t),"Resumen_Area"),XLSX.utils.book_append_sheet(c,XLSX.utils.json_to_sheet(n),"Resumen_Equipo"),XLSX.utils.book_append_sheet(c,XLSX.utils.json_to_sheet(a),"Tendencia_Mensual"),XLSX.utils.book_append_sheet(c,XLSX.utils.json_to_sheet(i),"Resumen_Tecnica"),XLSX.writeFile(c,`Analisis_Hallazgos_MONCON_${document.getElementById("todayRefInput").value}.xlsx`)}function to(){const e=new Blob([JSON.stringify(x,null,2)],{type:"application/json"}),o=URL.createObjectURL(e),t=document.createElement("a");t.href=o,t.download=`Respaldo_Hallazgos_ConFotos_${document.getElementById("todayRefInput").value}.json`,t.click(),URL.revokeObjectURL(o)}function oo(){const e=document.getElementById("todayRefInput").value||b(),o=x.filter(n=>n.estado==="ACTIVO");let t=`*REPORTE CONDICIONES ACTIVAS MONCON - MINA LOS COLORADOS*
`;t+=`📅 Fecha: ${e} | Total Activos: ${o.length}

`,o.forEach(n=>{const a=n.severidad==="CRITICA"?"🔴":n.severidad==="ALTA"?"🟠":"🟡";t+=`${a} *${n.equipo}* (${n.area}) - *${n.componente}*
`,t+=`   • Hallazgo: ${n.descripcion}
`,n.aviso&&(t+=`   • Aviso: ${n.aviso}
`),t+=`   • Próx. seguimiento: *${n.proximoSeg}*

`}),document.getElementById("waModalTitle").textContent="Reporte de Hallazgos Activos para WhatsApp",document.getElementById("waText").value=t.trim(),document.getElementById("waModal").classList.remove("hidden")}function no(){const e=document.getElementById("todayRefInput").value||b(),o=Z(),t=se(o),n=ae(o).slice(0,10),a=o.length,i=o.filter(l=>l.estado==="ACTIVO"),c=o.filter(l=>l.estado==="RESUELTO"),s=i.filter(l=>l.severidad==="CRITICA"),d=a?Math.round(c.length/a*100):0,u=Me();o.forEach(l=>{u[l.origen||"TERRENO"]++});const g=S==="ALL"?"Histórico completo":`Últimos ${S} meses`;let r=`*ANÁLISIS DE REINCIDENCIA DE FALLAS MONCON - MINA LOS COLORADOS*
`;r+=`📅 Fecha: ${e} | 🗓️ Periodo: ${g}
`,r+=`📊 Total: ${a} | Activos: ${i.length} | Resueltos: ${c.length} (${d}%)
`,r+=`🔴 Críticos activos: ${s.length}
`,r+=`🧭 Origen: ${me(u)}

`,r+=`*RESUMEN POR ÁREA* (ordenado por volumen)
`,t.slice(0,8).forEach(l=>{r+=`📍 *${l.area}* — ${l.total} total | ${l.activos} activos | ${l.resueltos} resueltos (${l.tasaResolucion}%)
`,r+=`   • Más fallas: *${l.topEquipo}* (${l.topEquipoN})
`,r+=`   • Componente recurrente: ${l.topComponente} (${l.topComponenteN})
`,(l.origenes.PLATAFORMA||l.origenes.SAP||l.origenes.EXTERNO)&&(r+=`   • Origen: ${me(l.origenes)}
`),l.criticosActivos&&(r+=`   • ⚠️ ${l.criticosActivos} crítico(s) activo(s) por atender
`)}),r+=`
*TOP EQUIPOS CON MÁS HALLAZGOS*
`,n.forEach((l,v)=>{const E=Object.entries(l.componentes).sort((A,$)=>$[1]-A[1])[0]||["—",0];r+=`${v+1}. *${l.equipo}* (${l.area}) — ${l.total} total | ${l.activos} activos | ${l.criticosActivos} críticos activos | ${l.tasaResolucion}% resuelto
`,r+=`   • Componente principal: ${E[0]} (${E[1]})
`}),s.length&&(r+=`
*PRIORIDAD INMEDIATA (CRÍTICOS ACTIVOS)*
`,s.slice().sort((l,v)=>String(l.proximoSeg||"").localeCompare(String(v.proximoSeg||""))).slice(0,5).forEach(l=>{r+=`🔴 *${l.equipo}* (${l.area}) · ${l.componente} — próx. control *${l.proximoSeg}*
`}));const m=ie(ne(),o),f=Ie(o);r+=`
*TENDENCIA (ÚLTIMOS 6 MESES)*
`,r+=`Detectados/Resueltos: ${m.map(l=>`${l.label} ${l.detectados}/${l.resueltos}`).join(" · ")}
`,f.length&&(r+=`
*FALLAS POR TÉCNICA*
`,f.slice(0,4).forEach(l=>{r+=`• ${l.tecnica}: ${l.total} total | ${l.activos} activos${l.criticos?` | ${l.criticos} crít.`:""}
`})),r+=`
_Generado desde la bitácora de Hallazgos MONCON._`,document.getElementById("waModalTitle").textContent="Informe de Reincidencia para WhatsApp",document.getElementById("waText").value=r.trim(),document.getElementById("waModal").classList.remove("hidden")}function ao(){document.getElementById("waText").select(),document.execCommand("copy"),h("Reporte copiado para WhatsApp.")}function tt(e){document.getElementById("viewActivos").classList.toggle("hidden",e!=="activos"),document.getElementById("viewHistorico").classList.toggle("hidden",e!=="historico"),document.getElementById("viewRanking").classList.toggle("hidden",e!=="ranking"),document.getElementById("filtersBar").classList.toggle("hidden",e==="ranking");const o="px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white transition flex items-center gap-2",t="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-500 hover:bg-slate-200 transition flex items-center gap-2";document.getElementById("tabActivosBtn").className=e==="activos"?o:t,document.getElementById("tabHistoricoBtn").className=e==="historico"?o:t,document.getElementById("tabRankingBtn").className=e==="ranking"?o:t}function so(e){tt("activos"),te=te===e?"ALL":e,y()}function B(e){document.getElementById(e).classList.add("hidden"),e==="findingModal"&&window.MonconUI&&typeof window.MonconUI.marcarEdicion=="function"&&window.MonconUI.marcarEdicion(null)}function io(){document.getElementById("ocrTextResult").value="",document.getElementById("gerenciaReportOutput").value="Sube un pantallazo o escribe notas para generar la minuta formal...",document.getElementById("gerenciaModal").classList.remove("hidden")}async function ro(e){const o=e.target.files[0];if(!o)return;const t=document.getElementById("ocrLoading");t.classList.remove("hidden");try{await ct();const n=await Tesseract.recognize(o,"spa",{logger:i=>console.log(i)});t.classList.add("hidden");const a=n.data.text||"";document.getElementById("ocrTextResult").value=a,ot()}catch(n){t.classList.add("hidden"),h("Error al procesar la imagen con OCR: "+n.message)}e.target.value=""}function ot(){const e=document.getElementById("ocrTextResult").value.trim(),o=document.getElementById("todayRefInput").value||b(),t=e.match(/MH\d+[A-Z]?|AR\d+/gi)||[],n=Array.from(new Set(t));let a=`📋 *MINUTA EJECUTIVA DE MANTENIMIENTO PREDICTIVO (MONCON)*
`;a+=`📍 *Instalación:* Mina Los Colorados (CPF Ingeniería / CMP)
`,a+=`📅 *Fecha:* ${o}
`,a+=`👤 *Emisor:* Supervisión de Vibraciones y Termografía
`,a+=`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

`,a+=`📌 *RESUMEN DE REQUERIMIENTOS Y HALLAZGOS EN TERRENO:*
`,e?e.split(/\r?\n/).map(c=>c.trim()).filter(Boolean).forEach(c=>{c.length>3&&(a+=`• ${c}
`)}):a+=`• Sin observaciones ingresadas.
`,n.length>0&&(a+=`
⚙️ *ACTIVOS IDENTIFICADOS EN EL REPORTE:* ${n.join(", ")}
`),a+=`
🛠️ *ACCIONES Y SOLICITUDES A JEFATURA:*
`,a+=`1. Coordinación de intervención en próxima ventana operacional.
`,a+=`2. Seguimiento de parámetros críticos mediante plataforma VibeMetrics Pro.

`,a+=`_Atentamente,
Equipo Predictivo Planta_`,document.getElementById("gerenciaReportOutput").value=a}function co(){document.getElementById("gerenciaReportOutput").select(),document.execCommand("copy"),h("Minuta gerencial copiada al portapapeles.")}function lo(){const e=document.getElementById("gerenciaReportOutput").value,o=new Blob([e],{type:"text/plain;charset=utf-8"}),t=URL.createObjectURL(o),n=document.createElement("a");n.href=t,n.download=`Minuta_Gerencia_MONCON_${document.getElementById("todayRefInput").value}.txt`,n.click(),URL.revokeObjectURL(t)}function uo(){const e=document.getElementById("waQuickParse").value.trim();if(!e){h("Pega el mensaje de WhatsApp primero.");return}const o=e.match(/(?:MH)?(\d{4,5}[A-Z]?)/i);if(o){let s=o[1].toUpperCase(),d=s.startsWith("MH")?s:"MH"+s;document.getElementById("fEquipo").value=d,Pe(d)}const t=e.toLowerCase();let n="Inspección Visual / Mecánica";t.includes("temperatura")||t.includes("grados")||t.includes("°c")||t.includes("termog")||t.includes("alza térmica")?n="Termografía":t.includes("vibracion")||t.includes("envolvente")||t.includes("ge")||t.includes("espectro")||t.includes("armonicos")||t.includes("rms")?n="Vibraciones":t.includes("ultrasond")||t.includes("tintas")||t.includes("fisura")||t.includes("end")?n="Ultrasonido / END":(t.includes("fuga")||t.includes("aceite")||t.includes("lubric"))&&(n="Lubricación / Fugas"),document.getElementById("fTecnica").value=n;let a="ALTA";t.includes("inmediata")||t.includes("urgente")||t.includes("critica")||t.includes("sobre 9")||t.includes("golpe fuerte")||t.includes("detencion")?a="CRITICA":t.includes("alarma")||t.includes("atencion")||t.includes("alza")?a="ALTA":a="MEDIA",document.getElementById("fSeveridad").value=a;let i=e.replace(/(?:MH)?\d{4,5}[A-Z]?/i,"").trim();i=i.replace(/^(polea|descanso|motor|reductor|jaula|caja|eje)[\s,]+/i,"$1 ");const c=i.split(/[,.]/)[0].trim();if(c&&(document.getElementById("fComponente").value=c.slice(0,45)),document.getElementById("fDescripcion").value=e,t.includes("se recomienda")||t.includes("cambio de")){const s=e.toLowerCase().indexOf("se recomienda");s!==-1&&(document.getElementById("fAccion").value=e.slice(s))}h("¡Mensaje de WhatsApp analizado y campos autocompletados con éxito!")}function M(e){return p(JSON.stringify(String(e??"")))}function p(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}Object.assign(window,{removeMediaItem:kt,openNewFindingModal:Dt,downloadExcelTemplate:Qt,openGerenciaModal:io,openWhatsappReport:oo,openAnalysisWhatsappReport:no,exportBackupJSON:to,filterByQuick:so,switchMainTab:tt,exportHistoryExcel:eo,closeModal:B,processWhatsappScreenshot:ro,generateGerenciaReportFromText:ot,copyGerenciaReport:co,downloadGerenciaTxt:lo,parseWhatsappMessage:uo,autoFillArea:Pe,setFollowFreq:qt,recalcNextFollowup:re,applySeveritySuggestion:Nt,setAnalysisPeriod:vt,openFreqConfigModal:pt,saveFreqConfigFromModal:mt,resetFreqConfig:gt,handlePhotoSelected:Ut,clearCurrentPhoto:Ye,saveFinding:zt,openEditFindingModal:We,openFollowupModal:Qe,recalcFollowupNext:Pt,saveFollowup:Vt,postponeFollowup:Ze,openResolveModal:Ke,confirmResolveFinding:Gt,reopenFinding:et,deleteFinding:Wt,openPhotoViewer:Jt,openEquipmentHistory:Yt,openAreaDetail:Ot,openFindingDetail:It,editFindingFromDetail:$t,followupFindingFromDetail:wt,postponeFindingFromDetail:Ht,resolveFindingFromDetail:Ct,reopenFindingFromDetail:St,copyWaText:ao});const $e=K.firebase.colecciones.hallazgos||"moncon_hallazgos_v4",po=K.firebase.colecciones.hallazgosMediaStorage||"hallazgos_media",nt="moncon_terreno_notif_mute";let F={},ue=new Set,pe=new Set,Le=!1,_=localStorage.getItem(nt)==="1";function mo(){if(!_)try{const e=window.AudioContext||window.webkitAudioContext;if(!e)return;const o=new e,t=o.createOscillator(),n=o.createGain();t.type="sine",t.frequency.setValueAtTime(880,o.currentTime),n.gain.setValueAtTime(.08,o.currentTime),n.gain.exponentialRampToValueAtTime(.001,o.currentTime+.35),t.connect(n),n.connect(o.destination),t.start(),t.stop(o.currentTime+.36)}catch{}}function go(e){if(!(!("Notification"in window)||Notification.permission!=="granted"))try{const o=Array.isArray(e.media)?e.media.length:e.foto?1:0,t=`${e.area||""} · ${e.criticidad||"ALERTA"} · ${e.descripcion||""}${o?` (${o} adj.)`:""}`,n=new Notification(`Nuevo Hallazgo Terreno: ${e.equipo}`,{body:t.slice(0,180),icon:"./assets/icons/icon-192.png",tag:`hallazgo-${e.id}`});n.onclick=()=>{window.focus(),oe(e),n.close()}}catch{}}function I(e){return String(e||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function fo(e){return!e||e<1024?`${e||0} B`:e<1024*1024?`${(e/1024).toFixed(0)} KB`:`${(e/(1024*1024)).toFixed(1)} MB`}function at(){if(document.getElementById("terrenoMediaModal"))return;const e=document.createElement("div");e.id="terrenoMediaModal",e.className="fixed inset-0 z-[70] hidden bg-black/85 backdrop-blur-sm flex items-center justify-center p-4",e.innerHTML=`
    <div class="bg-slate-900 border border-slate-700 text-slate-100 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl" onclick="event.stopPropagation()">
      <div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
        <div class="min-w-0">
          <h3 id="tmTitle" class="text-base font-bold truncate">Evidencia Multimedia</h3>
          <p id="tmMeta" class="text-xs text-slate-400 truncate"></p>
        </div>
        <button id="tmCloseBtn" type="button" class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      <div id="tmBody" class="p-5 overflow-y-auto space-y-4"></div>
    </div>
  `,e.addEventListener("click",()=>e.classList.add("hidden")),document.body.appendChild(e),document.getElementById("tmCloseBtn").addEventListener("click",()=>e.classList.add("hidden"));const o=document.createElement("div");o.id="terrenoNotifDock",o.className="fixed bottom-[4.75rem] right-5 sm:bottom-4 sm:right-44 z-40 flex items-center gap-2 print:hidden",o.innerHTML=`
    <button id="tmMigrateBtn" type="button" class="hidden text-xs font-semibold px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 shadow-lg" title="Migrar fotos Base64 antiguas a Firebase Storage para acelerar la carga">
      <i class="fa-solid fa-cloud-arrow-up mr-1.5"></i><span id="tmMigrateLabel">Optimizar fotos</span>
    </button>
    <button id="tmSoundBtn" type="button" class="text-xs px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 shadow-lg" title="Activar/silenciar sonido de alertas de terreno">
      <i class="fa-solid ${_?"fa-volume-xmark text-slate-400":"fa-volume-high text-emerald-400"}"></i>
    </button>
    <button id="tmPermBtn" type="button" class="hidden text-xs font-semibold px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-lg">
      <i class="fa-solid fa-bell mr-1.5"></i>Activar alertas navegador
    </button>
  `,document.body.appendChild(o);const t=document.getElementById("tmSoundBtn");t.addEventListener("click",()=>{_=!_,localStorage.setItem(nt,_?"1":"0"),t.innerHTML=`<i class="fa-solid ${_?"fa-volume-xmark text-slate-400":"fa-volume-high text-emerald-400"}"></i>`,window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast(_?"Sonido de alertas silenciado.":"Sonido de alertas activado.","info")});const n=document.getElementById("tmPermBtn");"Notification"in window&&Notification.permission==="default"&&(n.classList.remove("hidden"),n.addEventListener("click",async()=>{await Notification.requestPermission()==="granted"&&(n.classList.add("hidden"),window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast("Alertas de navegador activadas para nuevos reportes de terreno.","success"))}));const a=document.getElementById("tmMigrateBtn");a&&a.addEventListener("click",vo)}function xo(e){const o=e.split(","),t=(o[0].match(/:(.*?);/)||[])[1]||"image/jpeg",n=atob(o[1]),a=new Uint8Array(n.length);for(let i=0;i<n.length;i++)a[i]=n.charCodeAt(i);return new Blob([a],{type:t})}function st(){const e=document.getElementById("tmMigrateBtn"),o=document.getElementById("tmMigrateLabel");if(!e)return;const t=(K.terreno&&K.terreno.modoStorage||"spark_free")==="spark_free";if(!(window.MonconAuth&&window.MonconAuth.role==="administrador")||t){e.classList.add("hidden");return}const a=Object.keys(F).filter(i=>{const c=F[i];return c&&typeof c.foto=="string"&&c.foto.startsWith("data:image/")});a.length>0?(e.classList.remove("hidden"),o&&(o.textContent=`Optimizar ${a.length} foto${a.length>1?"s":""} Base64`)):e.classList.add("hidden")}async function vo(){const e=Object.keys(F).filter(i=>{const c=F[i];return c&&typeof c.foto=="string"&&c.foto.startsWith("data:image/")});if(!e.length||!(window.MonconUI&&typeof window.MonconUI.confirm=="function"?await window.MonconUI.confirm(`Se migrarán ${e.length} fotos antiguas en Base64 a Firebase Storage para acelerar la carga de la página. No se perderá ninguna foto.`,{title:"Optimizar fotos históricas",confirmText:"Migrar ahora"}):!0))return;const t=document.getElementById("tmMigrateBtn"),n=document.getElementById("tmMigrateLabel");t&&(t.disabled=!0);let a=0;for(let i=0;i<e.length;i++){const c=e[i],s=F[c];n&&(n.textContent=`Migrando ${i+1}/${e.length}...`);try{const d=xo(s.foto),u=qe(De,`${po}/${c}/legacy.jpg`);await new Promise((r,m)=>{Ne(u,d,{contentType:d.type||"image/jpeg",cacheControl:"public, max-age=31536000"}).on("state_changed",null,m,r)});const g=await _e(u);await k(H(w,`${$e}/${c}`),{foto:g}),a++}catch(d){console.error("Error migrando foto",c,d)}}t&&(t.disabled=!1),st(),window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast(`Optimización completada: ${a}/${e.length} fotos movidas a Firebase Storage.`,"success")}function ho(e){const o=e&&e.pancha?e.pancha:null,t=it(e),n=window.MonconAuth&&(window.MonconAuth.role==="administrador"||window.MonconAuth.role==="analista");let a="";if(o&&o.estado==="listo"){const c=String(o.severidadSugerida||"ALERTA").toUpperCase(),s=c==="CRITICO"||c==="DETENIDO"?"bg-rose-500/20 text-rose-200 border-rose-400/40":c==="NORMAL"?"bg-emerald-500/20 text-emerald-200 border-emerald-400/40":"bg-amber-500/20 text-amber-200 border-amber-400/40",d=Array.isArray(o.causasProbables)?o.causasProbables:[],u=Array.isArray(o.puntosVerificar)?o.puntosVerificar:[];a=`
      <div class="space-y-2.5 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded-md border font-bold ${s}">Severidad sugerida: ${I(c)}</span>
          <span class="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-semibold">${I(o.especialistaNombre||t.nombre)}</span>
        </div>
        ${d.length?`
          <div>
            <div class="font-bold text-slate-300 mb-1">Causas probables</div>
            <ul class="list-disc pl-4 space-y-0.5 text-slate-200">
              ${d.map(g=>`<li>${I(g)}</li>`).join("")}
            </ul>
          </div>`:""}
        ${u.length?`
          <div>
            <div class="font-bold text-slate-300 mb-1">Puntos a verificar</div>
            <ul class="list-disc pl-4 space-y-0.5 text-slate-200">
              ${u.map(g=>`<li>${I(g)}</li>`).join("")}
            </ul>
          </div>`:""}
        ${o.recomendacion?`
          <div class="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5 text-slate-200">
            <span class="font-bold text-cyan-300">Recomendación: </span>${I(o.recomendacion)}
          </div>`:""}
      </div>
    `}else o&&o.estado==="error"?a=`<p class="text-xs text-amber-200 font-medium">${I(dt())}</p>`:a=`<p class="text-xs text-slate-400">Apoyo diagnóstico disponible (${I(t.etiquetaCorta)}).</p>`;return`
    <div id="tmPanchaCard" class="rounded-xl bg-slate-950 border border-cyan-500/30 p-3.5 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
          <i class="fa-solid fa-robot"></i>
          <span>Pancha · Asistente de Diagnóstico CPF</span>
        </div>
        ${n&&e&&e.id?`
      <div class="flex items-center gap-1.5">
        <button type="button" data-pancha-run="vibraciones" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold">
          <i class="fa-solid fa-wave-square mr-1"></i>Vibraciones
        </button>
        <button type="button" data-pancha-run="lubricantes" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold">
          <i class="fa-solid fa-oil-can mr-1"></i>Lubricantes
        </button>
      </div>
    `:""}
      </div>
      <div id="tmPanchaContent">${a}</div>
    </div>
  `}function oe(e){at();const o=document.getElementById("terrenoMediaModal"),t=document.getElementById("tmTitle"),n=document.getElementById("tmMeta"),a=document.getElementById("tmBody"),i=Array.isArray(e.media)?e.media:[],c=e.tipoEquipo?` · ${e.tipoEquipo}`:"";t.textContent=`${e.equipo||"Hallazgo"}${c} — ${e.area||""} (${e.criticidad||""})`;const s=e.ubicacion&&e.ubicacion.lat?` · GPS: ${e.ubicacion.lat}, ${e.ubicacion.lng}`:"";n.textContent=`${e.fecha||""} ${e.hora||""} · ${e.autor||"Terreno"}${s}`;let d="";if(e.descripcion&&(d+=`<div class="rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-sm text-slate-200">${I(e.descripcion)}</div>`),d+=ho(e),window.MonconAuth&&(window.MonconAuth.role==="administrador"||window.MonconAuth.role==="analista")&&e.id){const r=e.fallaEvitada===!0?"checked":"",m=Number(e.horasEvitadas)||(String(e.criticidad||"").toUpperCase()==="CRITICO"?8:4);d+=`
      <div class="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <label class="inline-flex items-center gap-2 font-semibold text-emerald-200 cursor-pointer">
          <input id="tmAvoidedCheck" type="checkbox" ${r} class="rounded border-emerald-400" />
          <span><i class="fa-solid fa-shield-halved mr-1"></i>Marcar como Falla Evitada (Valor MONCON)</span>
        </label>
        <div class="flex items-center gap-2">
          <span class="text-slate-300">Horas prevenidas:</span>
          <input id="tmAvoidedHours" type="number" min="1" max="500" value="${m}" class="w-16 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white text-center" />
          <button id="tmAvoidedSave" type="button" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Guardar</button>
        </div>
      </div>
    `}if(i.length){const r=i.filter(f=>f.tipo==="image"),m=i.filter(f=>f.tipo==="video");m.length&&(d+=`<div class="space-y-3"><h4 class="text-xs font-bold uppercase tracking-wider text-purple-300"><i class="fa-solid fa-video mr-1.5"></i>Videos (${m.length}) — carga bajo demanda</h4>`,m.forEach((f,l)=>{const v=f.thumbUrl?` poster="${I(f.thumbUrl)}"`:"";d+=`
          <div class="rounded-xl overflow-hidden bg-black border border-slate-800">
            <video controls preload="metadata" playsinline${v} class="w-full max-h-[55vh] mx-auto">
              <source src="${I(f.url)}" type="${I(f.mimeType||"video/mp4")}" />
              Tu navegador no soporta reproducción de video.
            </video>
            <div class="px-3 py-2 bg-slate-950 text-[11px] text-slate-400 flex items-center justify-between">
              <span>Video ${l+1}${f.durationSec?` · ${f.durationSec} s`:""}</span>
              <span>${fo(f.sizeBytes)}</span>
            </div>
          </div>
        `}),d+="</div>"),r.length&&(d+=`<div class="space-y-2"><h4 class="text-xs font-bold uppercase tracking-wider text-blue-300"><i class="fa-solid fa-images mr-1.5"></i>Fotos (${r.length})</h4>`,d+='<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">',r.forEach((f,l)=>{const v=f.etiqueta?`<div class="px-2.5 py-1 bg-amber-500/15 text-amber-300 text-[11px] font-bold border-b border-slate-800"><i class="fa-solid fa-id-card mr-1"></i>${I(f.etiqueta)}</div>`:"";d+=`
          <a href="${I(f.url)}" target="_blank" rel="noopener" class="block rounded-xl overflow-hidden border border-slate-800 bg-slate-950 hover:border-blue-500 transition">
            ${v}
            <img src="${I(f.url)}" loading="lazy" alt="${I(f.etiqueta||"Foto "+(l+1))}" class="w-full max-h-80 object-contain bg-black" />
          </a>
        `}),d+="</div></div>")}else e.foto?d+=`<img src="${I(e.foto)}" alt="Evidencia" class="max-h-[70vh] mx-auto rounded-xl border border-slate-800" />`:d+='<p class="text-xs text-slate-400">Este hallazgo no tiene archivos multimedia adjuntos.</p>';a.innerHTML=d;const g=document.getElementById("tmAvoidedSave");g&&e.id&&g.addEventListener("click",async()=>{var f,l;const r=!!((f=document.getElementById("tmAvoidedCheck"))!=null&&f.checked),m=Math.max(0,Number(((l=document.getElementById("tmAvoidedHours"))==null?void 0:l.value)||0));try{await k(H(w,`${$e}/${e.id}`),{fallaEvitada:r,horasEvitadas:r?m:0}),window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast(r?`Falla evitada registrada (${m} h prevenidas).`:"Marca de falla evitada removida.","success")}catch{window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast("No se pudo guardar el valor de falla evitada.","error")}}),a.querySelectorAll("[data-pancha-run]").forEach(r=>{r.addEventListener("click",async()=>{const m=r.getAttribute("data-pancha-run")||"",f=document.getElementById("tmPanchaContent");f&&(f.innerHTML='<p class="text-xs text-cyan-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Consultando asistente...</p>');const l=await Fe(e.id,e,{especialista:m}),v={...e,pancha:l.pancha};oe(v)})}),o.classList.remove("hidden")}function bo(){const e=window.openPhotoViewer;window.openPhotoViewer=function(t){const n=F[t];if(n&&Array.isArray(n.media)&&n.media.length>0){oe(n);return}typeof e=="function"&&e(t)},window.openTerrenoMediaModal=oe}function Oe(){at(),bo(),be(H(w,$e),e=>{const o=e.val()||{};F=o,st();const t=Object.keys(o);if(!Le){t.forEach(a=>ue.add(a)),Le=!0;return}t.filter(a=>!ue.has(a)).forEach(a=>{ue.add(a);const i=o[a];i&&i.origen==="pwa_terreno"&&(mo(),window.MonconUI&&window.MonconUI.toast&&window.MonconUI.toast(`Nuevo reporte de terreno: ${i.equipo} (${i.area||""}) — ${i.criticidad||"ALERTA"}`,i.criticidad==="CRITICO"?"error":"info"),go(i),window.MonconAuth&&(window.MonconAuth.role==="administrador"||window.MonconAuth.role==="analista")&&!i.pancha&&!pe.has(a)&&(pe.add(a),Fe(a,i).catch(()=>{}).finally(()=>pe.delete(a))))})})}window.MonconAuth&&window.MonconAuth.user?Oe():document.addEventListener("moncon-auth-ready",Oe,{once:!0});
