// ============================================================================
// UTILIDADES COMPARTIDAS MONCON (Seguridad XSS, Fechas Locales y Gráficos)
// ============================================================================

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let FORMATO_DIA_SANTIAGO = null;

export function todaySantiagoISO(date = new Date()) {
  try {
    if (!FORMATO_DIA_SANTIAGO) {
      FORMATO_DIA_SANTIAGO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
    }
    return FORMATO_DIA_SANTIAGO.format(date);
  } catch (_e) {
    const dt = date instanceof Date ? date : new Date(date);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function formatDateDDMMYYYY(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  const short = s.match(/^(\d{2})-(\d{2})-(\d{2})$/);
  if (short) return `${short[1]}-${short[2]}-20${short[3]}`;
  return s;
}

export function getChartTheme() {
  const isTv = typeof document !== 'undefined' && document.documentElement.classList.contains('tv-mode');
  const scale = isTv ? 1.45 : 1;
  const css = (name, fallback) => {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (_e) {
      return fallback;
    }
  };
  const series = [
    css('--chart-s1', '#1D6FA5'),
    css('--chart-s2', '#6D28D9'),
    css('--chart-s3', '#0F766E'),
    css('--chart-s4', '#4338CA'),
    css('--chart-s5', '#0369A1'),
    css('--chart-s6', '#475569')
  ];
  return {
    isTv,
    scale,
    dpr: Math.max(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1),
    series,
    text: css('--chart-text', '#1E293B'),
    grid: css('--chart-grid', 'rgba(100, 116, 139, 0.18)'),
    ok: css('--status-ok', '#047857'),
    caution: css('--status-caution-solid', '#FACC15'),
    warn: css('--status-warn-solid', '#F97316'),
    crit: css('--status-crit-solid', '#DC2626'),
    neutral: css('--status-neutral', '#475569'),
    animation(pointCount = 0) {
      if (isTv || pointCount > 80) return false;
      return { duration: 220 };
    }
  };
}

export function debounce(fn, wait = 180) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

export function throttle(fn, wait = 150) {
  let last = 0;
  let timer = null;
  return function throttled(...args) {
    const now = Date.now();
    const rem = wait - (now - last);
    if (rem <= 0) {
      clearTimeout(timer);
      timer = null;
      last = now;
      fn.apply(this, args);
    } else if (!timer) {
      timer = setTimeout(() => {
        last = Date.now();
        timer = null;
        fn.apply(this, args);
      }, rem);
    }
  };
}

export function deepClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch (_) {
      // Fallback para objetos con funciones/proxies no clonables
    }
  }
  return JSON.parse(JSON.stringify(value));
}

export function stripUndefined(value) {
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefined(item)));
  }
  if (value !== null && typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out;
  }
  return value;
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  if (options && options.signal) {
    return fetch(url, options);
  }
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function safeStorageGet(storage, key, fallback = null) {
  try {
    if (!storage) return fallback;
    const raw = storage.getItem(key);
    return raw == null ? fallback : raw;
  } catch (_) {
    return fallback;
  }
}

export function safeStorageSet(storage, key, value) {
  try {
    if (!storage) return false;
    storage.setItem(key, value);
    return true;
  } catch (_) {
    return false;
  }
}
