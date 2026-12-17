// ============================================================================
// MODO TV (sala de monitoreo)
// ----------------------------------------------------------------------------
// - Se activa con ?tv=1 en cualquier módulo o con el botón flotante "Modo TV".
// - Al activarlo entra en pantalla completa; al salir de pantalla completa (Esc)
//   también se desactiva el modo. Si el navegador bloquea la pantalla completa,
//   queda disponible el botón "Pantalla completa".
// - ?tv=0 lo desactiva. El estado se guarda en este navegador (localStorage).
// - Escala textos y gráficos para pantallas grandes y evita que la pantalla
//   se apague mientras el modo está activo (Wake Lock, si el navegador lo permite).
// - window.MonconTV = { enabled(), toggle(), set(on), enterFullscreen(), isFullscreen() }
// ============================================================================

const TV_KEY = 'moncon_tv';
const STYLE_ID = 'moncon-tv-style';

const params = new URLSearchParams(window.location.search);
const urlTv = params.get('tv');
if (urlTv === '0' || urlTv === '1') {
  try { localStorage.setItem(TV_KEY, urlTv); } catch (e) {}
  params.delete('tv');
  const query = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
}

function isLargeDisplayNoTouch() {
  try {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return !coarse && window.screen && window.screen.width >= 1920 && window.screen.height >= 1080;
  } catch (e) {
    return false;
  }
}

function readState() {
  try {
    const saved = localStorage.getItem(TV_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
    return isLargeDisplayNoTouch();
  } catch (e) {
    return false;
  }
}

let tvOn = readState();
document.documentElement.classList.toggle('tv-mode', tvOn);

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // Los tokens y escala tipográfica de html.tv-mode viven centralizados en css/theme.css (sección 9B).
  style.textContent = `
    html.tv-mode #tvToggle { opacity: 0.45; }
    html.tv-mode #tvToggle:hover { opacity: 1; }
    html.tv-mode #tvFullscreen { opacity: 0.85; }
    html.tv-mode #tvFullscreen:hover { opacity: 1; }
  `;
  document.head.appendChild(style);
}

function chartTextColor() {
  const ui = window.MonconUI;
  const dark = !!(ui && typeof ui.getTheme === 'function' && ui.getTheme() === 'dark');
  return dark ? '#F9FAFB' : '#0F172A';
}

function applyChartDefaults() {
  if (!window.Chart) return;
  // Densidad mínima de 2x: los gráficos no se ven pixelados en TV ni en pantallas 1x.
  window.Chart.defaults.devicePixelRatio = Math.max(2, window.devicePixelRatio || 1);
  window.Chart.defaults.font.size = tvOn ? 16 : 12;
  // Alto contraste en ejes y leyendas, coherente con el tema activo.
  window.Chart.defaults.color = chartTextColor();
  if (window.Chart.defaults.plugins && window.Chart.defaults.plugins.legend) {
    window.Chart.defaults.plugins.legend.labels.color = window.Chart.defaults.color;
  }
}

function onThemeChange() {
  applyChartDefaults();
  if (window.Chart) {
    const textColor = chartTextColor();
    const instances = (window.Chart.instances ? Object.values(window.Chart.instances) : []);
    instances.forEach((inst) => {
      try {
        if (inst && inst.options) {
          inst.options.color = textColor;
          if (inst.options.scales) {
            Object.values(inst.options.scales).forEach((scale) => {
              if (scale.ticks) scale.ticks.color = textColor;
              if (scale.title) scale.title.color = textColor;
            });
          }
          if (inst.options.plugins && inst.options.plugins.legend && inst.options.plugins.legend.labels) {
            inst.options.plugins.legend.labels.color = textColor;
          }
          inst.update('none');
        }
      } catch (e) {}
    });
  }
}

document.addEventListener('moncon-theme-change', onThemeChange);

function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
}

let lastFullscreenWarning = 0;

function fullscreenFailed() {
  updateButton();
  const now = Date.now();
  if (now - lastFullscreenWarning < 8000) return;
  lastFullscreenWarning = now;
  if (window.MonconUI && typeof window.MonconUI.toast === 'function') {
    window.MonconUI.toast('El navegador bloqueó la pantalla completa. Usa F11 o el botón de pantalla completa del navegador.', {
      type: 'warning',
      title: 'Modo TV'
    });
  }
}

function enterFullscreen() {
  const el = document.documentElement;
  const request = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
  if (!request) {
    fullscreenFailed();
    return;
  }
  let result;
  try {
    result = request.call(el);
  } catch (e) {
    fullscreenFailed();
    return;
  }
  if (result && typeof result.then === 'function') result.catch(fullscreenFailed);
}

function exitFullscreen() {
  if (!isFullscreen()) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
  if (!exit) return;
  try {
    const result = exit.call(document);
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (e) {}
}

let wakeLock = null;

async function keepAwake() {
  if (!tvOn || !('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (e) {
    wakeLock = null;
  }
}

async function releaseAwake() {
  const lock = wakeLock;
  wakeLock = null;
  if (!lock) return;
  try { await lock.release(); } catch (e) {}
}

function updateButton() {
  const btn = document.getElementById('tvToggle');
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(tvOn));
  btn.title = tvOn ? 'Desactivar modo TV y salir de pantalla completa' : 'Activar modo TV en pantalla completa';
  btn.innerHTML = `<i class="fa-solid fa-tv"></i><span>${tvOn ? 'Salir del modo TV' : 'Modo TV'}</span>`;

  const full = document.getElementById('tvFullscreen');
  if (full) full.style.display = tvOn && !isFullscreen() ? 'inline-flex' : 'none';
}

function setTv(on) {
  const changed = on !== tvOn;
  tvOn = on;
  document.documentElement.classList.toggle('tv-mode', on);

  try { localStorage.setItem(TV_KEY, on ? '1' : '0'); } catch (e) {}

  if (window.Chart) window.Chart.defaults.font.size = on ? 14 : 12;
  updateButton();

  if (on) {
    if (changed) enterFullscreen();
    keepAwake();
  } else {
    releaseAwake();
    exitFullscreen();
  }

  if (changed) {
    document.dispatchEvent(new CustomEvent('moncon-tv-change', { detail: { on } }));
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
}

function toggle() {
  setTv(!tvOn);
}

function mountToggle() {
  if (document.getElementById('tvToggle')) return;

  const dock = document.createElement('div');
  dock.id = 'tvControls';
  dock.className = 'mp-fab-dock print:hidden';

  const menu = document.createElement('div');
  menu.id = 'mpFabDockMenu';
  menu.className = 'mp-fab-dock__menu hidden';

  const btn = document.createElement('button');
  btn.id = 'tvToggle';
  btn.type = 'button';
  btn.className = 'mp-btn w-full justify-start text-xs';
  btn.addEventListener('click', toggle);

  const full = document.createElement('button');
  full.id = 'tvFullscreen';
  full.type = 'button';
  full.title = 'Entrar a pantalla completa';
  full.className = 'mp-btn mp-btn--primary w-full justify-start text-xs';
  full.innerHTML = '<i class="fa-solid fa-expand"></i><span>Pantalla completa</span>';
  full.style.display = 'none';
  full.addEventListener('click', enterFullscreen);

  const panchaShortcut = document.createElement('button');
  panchaShortcut.id = 'dockPanchaBtn';
  panchaShortcut.type = 'button';
  panchaShortcut.className = 'mp-btn w-full justify-start text-xs';
  panchaShortcut.innerHTML = '<i class="fa-solid fa-robot"></i><span>Asistente Pancha</span>';
  panchaShortcut.addEventListener('click', () => {
    menu.classList.add('hidden');
    const pBtn = document.getElementById('panchaFabBtn');
    if (pBtn) pBtn.click();
  });

  menu.append(btn, full, panchaShortcut);

  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'mpFabDockToggle';
  toggleBtn.type = 'button';
  toggleBtn.className = 'mp-fab-dock__toggle';
  toggleBtn.setAttribute('aria-expanded', 'false');
  toggleBtn.title = 'Mostrar u ocultar controles rápidos (Modo TV, Pantalla completa, Pancha)';
  toggleBtn.innerHTML = '<i class="fa-solid fa-sliders"></i><span class="hidden sm:inline">Controles</span>';
  toggleBtn.addEventListener('click', () => {
    const isHidden = menu.classList.toggle('hidden');
    toggleBtn.setAttribute('aria-expanded', String(!isHidden));
  });

  dock.append(menu, toggleBtn);
  document.body.appendChild(dock);
  updateButton();
}

function onFullscreenChange() {
  updateButton();
  // El modo TV está pensado para pantalla completa: si se sale con Esc,
  // se desactiva también el modo para no quedar en un estado intermedio.
  if (tvOn && !isFullscreen()) setTv(false);
}

document.addEventListener('fullscreenchange', onFullscreenChange);
document.addEventListener('webkitfullscreenchange', onFullscreenChange);
document.addEventListener('fullscreenerror', fullscreenFailed);
document.addEventListener('webkitfullscreenerror', fullscreenFailed);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepAwake();
});

injectStyles();
applyChartDefaults();
mountToggle();
keepAwake();

window.MonconTV = {
  enabled: () => tvOn,
  toggle,
  set: setTv,
  enterFullscreen,
  isFullscreen
};
