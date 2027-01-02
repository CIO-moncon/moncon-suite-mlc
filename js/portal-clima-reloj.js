// ============================================================================
// js/portal-clima-reloj.js — Reloj local y pronóstico climático 5 días (MLC)
// Extraído desde index.html y modernizado a ES2023+ con AbortSignal.timeout
// ============================================================================

import { escapeHtml, fetchWithTimeout, safeStorageGet, safeStorageSet } from './utils.js?v=2026-12-22f';
import { CONFIG_PLANTA, tenantCacheKey, obtenerUbicacionFaena } from './config-planta.js?v=2026-12-30v2';
import { bucleVisible } from './movimiento-core.js?v=2027-01-02v1';

const UBI = obtenerUbicacionFaena();
const CACHE_KEY = tenantCacheKey('moncon_weather_5d_v1');
const CACHE_TTL_MS = 15 * 60 * 1000;
const WEATHER_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(UBI.lat)}&longitude=${encodeURIComponent(UBI.lon)}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&timezone=${encodeURIComponent(UBI.zonaHoraria)}`;
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function updateClock() {
  const now = new Date();
  const timeEl = document.getElementById('welcomeTime');
  if (timeEl) {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    timeEl.innerHTML = `<i class="fa-regular fa-clock text-[10px]" aria-hidden="true"></i> ${hh}:${mm}`;
  }
  const dateEl = document.getElementById('welcomeDate');
  if (dateEl) {
    const dd = String(now.getDate()).padStart(2, '0');
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    dateEl.innerHTML = `<i class="fa-regular fa-calendar text-[10px]" aria-hidden="true"></i> ${dd}-${mo}-${yyyy}`;
  }
}

function weatherIconForCode(code) {
  if (code === 0) return 'fa-sun text-amber-300';
  if (code <= 3) return 'fa-cloud-sun text-amber-200';
  if (code <= 48) return 'fa-smog text-slate-300';
  if (code <= 67) return 'fa-cloud-rain text-sky-300';
  if (code <= 77) return 'fa-snowflake text-cyan-200';
  if (code <= 82) return 'fa-cloud-showers-heavy text-sky-300';
  return 'fa-cloud-bolt text-amber-300';
}

function formatDayLabel(isoDate, idx) {
  if (idx === 0) return 'Hoy';
  if (idx === 1) return 'Mañana';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return `${DIAS[d.getDay()]} ${parts[2]}/${parts[1]}`;
}

function renderWeather(data) {
  const el = document.getElementById('welcomeWeather');
  const daysEl = document.getElementById('welcomeWeatherDays');
  if (el && data && Number.isFinite(Number(data.temp))) {
    const temp = Math.round(Number(data.temp));
    el.innerHTML = `<i class="fa-solid ${weatherIconForCode(Number(data.code) || 0)} text-[10px]" aria-hidden="true"></i> ${temp}°C`;
  }
  if (daysEl && Array.isArray(data?.days) && data.days.length) {
    daysEl.innerHTML = data.days
      .map(
        (d, idx) => {
          const min = Number.isFinite(Number(d?.min)) ? Math.round(Number(d.min)) : '—';
          const max = Number.isFinite(Number(d?.max)) ? Math.round(Number(d.max)) : '—';
          const label = escapeHtml(formatDayLabel(d?.date, idx));
          return (
            `<div class="flex items-center justify-between gap-2">` +
            `<span class="text-slate-300 w-20">${label}</span>` +
            `<i class="fa-solid ${weatherIconForCode(Number(d?.code) || 0)} text-xs" aria-hidden="true"></i>` +
            `<span class="mono tabular-nums text-right text-slate-200">${min}° / <strong>${max}°</strong></span>` +
            `</div>`
          );
        }
      )
      .join('');
  }
}

async function loadPlantWeather() {
  const rawCache = safeStorageGet(globalThis.localStorage, CACHE_KEY);
  if (rawCache) {
    try {
      const cached = JSON.parse(rawCache);
      if (cached && Date.now() - Number(cached.ts || 0) < CACHE_TTL_MS) {
        renderWeather(cached);
        return;
      }
    } catch (_) {
      // caché corrupto: se ignora y se consulta nuevamente
    }
  }

  if (!navigator.onLine) return;
  try {
    const res = await fetchWithTimeout(WEATHER_URL, {}, 8000);
    if (!res.ok) return;
    const json = await res.json();
    if (!json?.current) return;
    const times = Array.isArray(json.daily?.time) ? json.daily.time : [];
    const days = times.slice(0, 5).map((date, i) => ({
      date,
      code: Number(json.daily?.weather_code?.[i] ?? 0),
      max: Math.round(json.daily?.temperature_2m_max?.[i] ?? 0),
      min: Math.round(json.daily?.temperature_2m_min?.[i] ?? 0)
    }));
    const payload = {
      temp: Math.round(json.current.temperature_2m),
      code: Number(json.current.weather_code ?? 0),
      days,
      ts: Date.now()
    };
    renderWeather(payload);
    safeStorageSet(globalThis.localStorage, CACHE_KEY, JSON.stringify(payload));
  } catch (_) {
    // red no disponible o timeout: se conserva estado previo
  }
}

let clockTimer = null;

// Solo corre con la pestaña visible (js/movimiento-core.js); al volver, la hora se
// pone al día al tiro en vez de esperar hasta 30 s.
function startClockTimer() {
  if (clockTimer) clockTimer();
  clockTimer = bucleVisible(updateClock, 30000);
}

function initPortalClockAndWeather() {
  updateClock();
  loadPlantWeather();
  startClockTimer();
  window.addEventListener('pagehide', () => {
    if (clockTimer) {
      clockTimer();
      clockTimer = null;
    }
  });
  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted) {
      updateClock();
      startClockTimer();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPortalClockAndWeather, { once: true });
} else {
  initPortalClockAndWeather();
}
