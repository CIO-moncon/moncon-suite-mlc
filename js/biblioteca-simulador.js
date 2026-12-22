// ============================================================================
// js/biblioteca-simulador.js — Simulador interactivo de espectros y órbitas
// Extraído desde biblioteca.html para modularidad y caché separada.
// ============================================================================

    import { KNOWLEDGE, HEALTHY_ORBIT, orbitPoints } from './biblioteca-contenido.js?v=2026-12-07g';

const $ = (id) => document.getElementById(id);

    // Densidad mínima de 2x para que los gráficos no se vean pixelados en TV o pantallas grandes.
    const CHART_DPR = Math.max(2, window.devicePixelRatio || 1);
    const uiScale = () => (document.documentElement.classList.contains('tv-mode') ? 1.6 : 1);
    let chartLoading = null;
    const CHART_SRC = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js';
    const CHART_SRI = 'sha384-JUh163oCRItcbPme8pYnROHQMC6fNKTBWtRG3I3I0erJkzNgL7uxKlNwcrcFKeqF';
    function loadChart() {
      if (window.Chart) return Promise.resolve(window.Chart);
      if (!chartLoading) {
        chartLoading = new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = CHART_SRC;
          script.integrity = CHART_SRI;
          script.crossOrigin = 'anonymous';
          script.onload = () => resolve(window.Chart);
          script.onerror = () => { chartLoading = null; script.remove(); reject(new Error('chart')); };
          document.head.appendChild(script);
        });
      }
      return chartLoading;
    }

    const chartBgPlugin = {
      id: 'chartBg',
      beforeDraw(chart) {
        const ctx = chart.ctx;
        const isLight = document.documentElement.getAttribute('data-theme') === 'light';
        const bg = getComputedStyle(document.documentElement).getPropertyValue('--mp-surface').trim() || (isLight ? '#FFFFFF' : '#111827');
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, chart.width, chart.height);
        ctx.restore();
      }
    };

    function chartTheme() {
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const cs = getComputedStyle(document.documentElement);
      const cssVar = (name, fb) => cs.getPropertyValue(name).trim() || fb;
      return {
        isLight,
        grid: isLight ? 'rgba(226,232,240,0.7)' : cssVar('--mp-border', 'rgba(255,255,255,0.08)'),
        tick: isLight ? '#64748B' : cssVar('--mp-text-muted', '#94A3B8'),
        legend: isLight ? '#475569' : cssVar('--mp-text-muted', '#94A3B8'),
        refLine: isLight ? '#94A3B8' : '#64748B',
        spectrumFault: isLight ? '#E11D48' : '#FA8072',
        spectrumFill: isLight ? 'rgba(225,29,72,0.10)' : 'rgba(250,128,114,0.18)',
        waveform: isLight ? '#0B2545' : '#06B6D4',
        orbit: isLight ? '#0B2545' : '#22D3EE',
        envelope: isLight ? '#7C3AED' : '#C084FC',
        envelopeFill: isLight ? 'rgba(124,58,237,0.08)' : 'rgba(192,132,252,0.16)'
      };
    }

    const P = (freq, amp, label) => ({ freq, amp, label });

    const FAULTS = {
      healthy: {
        label: 'Máquina sana',
        category: 'Referencia',
        icon: 'fa-circle-check',
        summary: 'Referencia sin falla dominante. Se usa como línea base para comparar la evolución.',
        typical: '1X bajo, armónicos menores y piso de ruido estable.',
        atypical: 'Leve elevación de 1X/2X por carga o montaje; no confundir con falla.',
        actions: 'Mantener la línea base, repetir en la misma condición y comparar tendencia.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.fr, 0.36, '1X'), P(2 * f.fr, 0.12, '2X'), P(3 * f.fr, 0.06, '3X')]
            : [P(f.fr, 0.28, '1X'), P(2 * f.fr, 0.07, '2X'), P(3 * f.fr, 0.03, '3X')];
          return { peaks, noise: 0.02, broadband: 0, envelopePeaks: [] };
        }
      },

      unbalance: {
        label: 'Desbalance',
        category: 'Mecánicas',
        icon: 'fa-weight-hanging',
        summary: 'Masa distribuida fuera del centro de giro. La fuerza centrífuga crece con el cuadrado de la velocidad.',
        typical: '1X radial dominante, fase estable y amplitud que crece con la carga y las RPM.',
        atypical: '1X con 2X/3X o 0.5X por soltura o pata coja; puede aparecer componente axial.',
        actions: 'Balancear en sitio, verificar masa y limpieza, revisar acople y montaje.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.fr, 1.0, '1X'), P(2 * f.fr, 0.28, '2X'), P(3 * f.fr, 0.15, '3X'), P(0.5 * f.fr, 0.10, '0.5X')]
            : [P(f.fr, 1.0, '1X'), P(2 * f.fr, 0.06, '2X'), P(3 * f.fr, 0.03, '3X')];
          return { peaks, noise: 0.025, broadband: 0, envelopePeaks: [] };
        }
      },

      misalignment: {
        label: 'Desalineación',
        category: 'Mecánicas',
        icon: 'fa-arrows-left-right',
        summary: 'Ejes no colineales. Genera esfuerzos alternantes en el acople y en los descansos.',
        typical: '1X y 2X, con 2X axial fuerte y fase característica entre lados del acople.',
        atypical: '3X/4X, armónicos altos y ruido; puede simular soltura o falla de rodamiento.',
        actions: 'Alineación láser, revisar patas, acople, dilatación térmica y torque de pernos.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(2 * f.fr, 1.0, '2X axial'), P(3 * f.fr, 0.60, '3X'), P(4 * f.fr, 0.35, '4X'), P(f.fr, 0.40, '1X'), P(5 * f.fr, 0.20, '5X')]
            : [P(2 * f.fr, 0.95, '2X axial'), P(f.fr, 0.55, '1X'), P(3 * f.fr, 0.35, '3X')];
          return { peaks, noise: 0.03, broadband: 0.01, envelopePeaks: [] };
        }
      },

      looseness: {
        label: 'Soltura mecánica',
        category: 'Mecánicas',
        icon: 'fa-screwdriver-wrench',
        summary: 'Uniones o montajes con holgura. La respuesta deja de ser lineal y aparecen muchos armónicos.',
        typical: '0.5X y armónicos de 1X (1X a 5X), fase inestable y dirección variable.',
        atypical: 'Armónicos hasta 10X, piso de ruido elevado y subarmónicos.',
        actions: 'Reapriete, revisar pernos, grouting, patas, grietas y contacto intermitente.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(0.5 * f.fr, 0.80, '0.5X'), P(f.fr, 0.70, '1X'), P(2 * f.fr, 0.70, '2X'), P(3 * f.fr, 0.60, '3X'), P(4 * f.fr, 0.45, '4X'), P(5 * f.fr, 0.35, '5X'), P(6 * f.fr, 0.25, '6X'), P(7 * f.fr, 0.18, '7X')]
            : [P(f.fr, 0.80, '1X'), P(2 * f.fr, 0.65, '2X'), P(3 * f.fr, 0.50, '3X'), P(0.5 * f.fr, 0.40, '0.5X'), P(4 * f.fr, 0.35, '4X'), P(5 * f.fr, 0.25, '5X')];
          return { peaks, noise: 0.05, broadband: 0.03, envelopePeaks: [] };
        }
      },

      belt: {
        label: 'Correa / poleas',
        category: 'Mecánicas',
        icon: 'fa-link',
        summary: 'Transmisión por correa con tensión incorrecta, desgaste o poleas desalineadas.',
        typical: 'Frecuencia de correa con armónicos, además de 1X y 2X de las poleas.',
        atypical: 'Modulación por 1X, ruido ancho y múltiples poleas o correas.',
        actions: 'Verificar tensión, alineación de poleas, estado de correa, poleas y rodamientos.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.belt, 1.0, 'Frecuencia de correa'), P(2 * f.belt, 0.60, '2× correa'), P(3 * f.belt, 0.35, '3× correa'), P(f.fr, 0.25, '1X'), ...(f.belt > f.fr * 1.05 ? [P(f.belt - f.fr, 0.22, 'Correa−1X')] : []), P(f.belt + f.fr, 0.22, 'Correa+1X')]
            : [P(f.belt, 0.80, 'Frecuencia de correa'), P(f.fr, 0.35, '1X'), P(2 * f.belt, 0.35, '2× correa'), P(2 * f.fr, 0.20, '2X')];
          return { peaks, noise: 0.04, broadband: 0.02, envelopePeaks: [] };
        }
      },

      resonance: {
        label: 'Resonancia',
        category: 'Mecánicas',
        icon: 'fa-tower-broadcast',
        summary: 'Excitación cercana a una frecuencia natural de la estructura o del componente.',
        typical: 'Pico en la frecuencia natural, con amplificación alta y sensibilidad a la velocidad.',
        atypical: 'Múltiples frecuencias naturales, ruido y respuesta no lineal.',
        actions: 'Análisis modal, rigidizar, cambiar velocidad de operación o aislar la excitación.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.natural, 1.0, 'Frecuencia natural'), P(0.5 * f.natural, 0.40, 'Subarmónico'), P(1.5 * f.natural, 0.30, 'Armónico'), P(f.fr, 0.15, '1X')]
            : [P(f.natural, 0.90, 'Frecuencia natural'), P(f.fr, 0.22, '1X'), P(2 * f.fr, 0.10, '2X')];
          return { peaks, noise: 0.05, broadband: 0.03, envelopePeaks: [] };
        }
      },

      oilWhirl: {
        label: 'Oil whirl',
        category: 'Mecánicas',
        icon: 'fa-oil-can',
        summary: 'Inestabilidad de la película lubricante en cojinetes de deslizamiento.',
        typical: 'Componente subsincrónica 0.42X–0.48X, con 1X bajo y sensible a carga/viscosidad.',
        atypical: '0.5X, armónicos y ruido; puede evolucionar a oil whip.',
        actions: 'Revisar holgura, viscosidad, carga, presión y temperatura del aceite.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(0.42 * f.fr, 1.0, '0.42X'), P(0.5 * f.fr, 0.55, '0.5X'), P(2 * 0.42 * f.fr, 0.30, '2×0.42X'), P(f.fr, 0.30, '1X'), P(0.25 * f.fr, 0.20, '0.25X')]
            : [P(0.42 * f.fr, 0.85, '0.42X'), P(0.5 * f.fr, 0.35, '0.5X'), P(f.fr, 0.20, '1X')];
          return { peaks, noise: 0.04, broadband: 0.03, envelopePeaks: [] };
        }
      },

      bearingOuter: {
        label: 'Rodamiento · pista exterior',
        category: 'Rodamientos',
        icon: 'fa-circle-dot',
        summary: 'Defecto en la pista exterior. La frecuencia BPFO suele ser la primera firma espectral clara.',
        typical: 'BPFO y armónicos; la envolvente confirma impactos repetitivos.',
        atypical: 'Armónicos altos, bandas laterales ±FTF y ruido de alta frecuencia.',
        actions: 'Confirmar con envolvente, revisar lubricación y temperatura; planificar cambio.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.bpfo, 1.0, 'BPFO'), P(2 * f.bpfo, 0.55, '2×BPFO'), P(3 * f.bpfo, 0.32, '3×BPFO'), P(4 * f.bpfo, 0.20, '4×BPFO'), P(f.bpfo - f.ftf, 0.22, 'BPFO−FTF'), P(f.bpfo + f.ftf, 0.22, 'BPFO+FTF'), P(f.fr, 0.18, '1X modulación')]
            : [P(f.bpfo, 0.90, 'BPFO'), P(2 * f.bpfo, 0.45, '2×BPFO'), P(3 * f.bpfo, 0.22, '3×BPFO')];
          return {
            peaks, noise: 0.035, broadband: 0.05,
            envelopePeaks: [P(f.bpfo, 1.0, 'BPFO'), P(2 * f.bpfo, 0.55, '2×BPFO'), P(3 * f.bpfo, 0.30, '3×BPFO'), P(4 * f.bpfo, 0.18, '4×BPFO')]
          };
        }
      },

      bearingInner: {
        label: 'Rodamiento · pista interior',
        category: 'Rodamientos',
        icon: 'fa-circle-notch',
        summary: 'Defecto en la pista interior. La frecuencia BPFI aparece modulada por la rotación del eje.',
        typical: 'BPFI y armónicos con bandas laterales ±1X.',
        atypical: 'Bandas laterales múltiples, suma/diferencia de frecuencias y ruido.',
        actions: 'Confirmar con envolvente y análisis de aceite; planificar intervención.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.bpfi, 1.0, 'BPFI'), P(2 * f.bpfi, 0.50, '2×BPFI'), P(f.bpfi - f.fr, 0.30, 'BPFI−1X'), P(f.bpfi + f.fr, 0.30, 'BPFI+1X'), P(2 * f.bpfi - f.fr, 0.22, '2×BPFI−1X'), P(2 * f.bpfi + f.fr, 0.22, '2×BPFI+1X')]
            : [P(f.bpfi, 0.90, 'BPFI'), P(2 * f.bpfi, 0.40, '2×BPFI'), P(f.bpfi - f.fr, 0.25, 'BPFI−1X'), P(f.bpfi + f.fr, 0.25, 'BPFI+1X')];
          return {
            peaks, noise: 0.035, broadband: 0.05,
            envelopePeaks: [P(f.bpfi, 1.0, 'BPFI'), P(2 * f.bpfi, 0.50, '2×BPFI'), P(f.bpfi - f.fr, 0.35, 'BPFI−1X'), P(f.bpfi + f.fr, 0.35, 'BPFI+1X')]
          };
        }
      },

      bearingBall: {
        label: 'Rodamiento · elemento rodante',
        category: 'Rodamientos',
        icon: 'fa-baseball',
        summary: 'Defecto en un elemento rodante. Habitualmente se observa 2×BSF por el paso por la zona cargada.',
        typical: '2×BSF dominante, BSF y componente FTF.',
        atypical: '4×BSF, bandas laterales de FTF y ruido.',
        actions: 'Revisar lubricación, jaula y temperatura; planificar reemplazo.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(2 * f.bsf, 1.0, '2×BSF'), P(f.bsf, 0.50, 'BSF'), P(4 * f.bsf, 0.30, '4×BSF'), P(2 * f.bsf - f.ftf, 0.25, '2×BSF−FTF'), P(2 * f.bsf + f.ftf, 0.25, '2×BSF+FTF'), P(f.ftf, 0.20, 'FTF')]
            : [P(2 * f.bsf, 0.85, '2×BSF'), P(f.bsf, 0.35, 'BSF'), P(4 * f.bsf, 0.20, '4×BSF'), P(f.ftf, 0.15, 'FTF')];
          return {
            peaks, noise: 0.04, broadband: 0.04,
            envelopePeaks: [P(2 * f.bsf, 1.0, '2×BSF'), P(f.bsf, 0.50, 'BSF'), P(4 * f.bsf, 0.30, '4×BSF')]
          };
        }
      },

      bearingCage: {
        label: 'Rodamiento · jaula',
        category: 'Rodamientos',
        icon: 'fa-border-all',
        summary: 'Desgaste o daño de la jaula. La frecuencia FTF suele ser de baja amplitud.',
        typical: 'FTF y armónicos; puede pasar desapercibido en el espectro directo.',
        atypical: 'Bandas laterales ±1X, ruido y múltiples componentes FTF.',
        actions: 'Inspección de jaula, lubricación y reemplazo del rodamiento.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.ftf, 1.0, 'FTF'), P(2 * f.ftf, 0.55, '2×FTF'), P(3 * f.ftf, 0.30, '3×FTF'), P(f.ftf + f.fr, 0.20, 'FTF+1X'), P(2 * f.ftf + f.fr, 0.15, '2×FTF+1X'), P(f.fr, 0.18, '1X')]
            : [P(f.ftf, 0.70, 'FTF'), P(2 * f.ftf, 0.35, '2×FTF'), P(3 * f.ftf, 0.18, '3×FTF')];
          return {
            peaks, noise: 0.04, broadband: 0.03,
            envelopePeaks: [P(f.ftf, 1.0, 'FTF'), P(2 * f.ftf, 0.50, '2×FTF'), P(3 * f.ftf, 0.25, '3×FTF')]
          };
        }
      },

      gear: {
        label: 'Engranaje',
        category: 'Engranajes',
        icon: 'fa-gears',
        summary: 'Engranajes con desgaste, desalineación o carga irregular. La GMF y sus bandas laterales son la clave.',
        typical: 'GMF y 2×GMF con bandas laterales ±1X.',
        atypical: 'Muchas bandas laterales, 3×GMF, frecuencias fantasma y ruido.',
        actions: 'Revisar lubricación, alineación, estado de dientes, carga y juego.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.gmf, 1.0, 'GMF'), P(2 * f.gmf, 0.55, '2×GMF'), P(3 * f.gmf, 0.30, '3×GMF'), P(f.gmf - f.fr, 0.35, 'GMF−1X'), P(f.gmf + f.fr, 0.35, 'GMF+1X'), P(f.gmf - 2 * f.fr, 0.22, 'GMF−2X'), P(f.gmf + 2 * f.fr, 0.22, 'GMF+2X'), P(f.fr, 0.20, '1X')]
            : [P(f.gmf, 0.95, 'GMF'), P(2 * f.gmf, 0.38, '2×GMF'), P(f.gmf - f.fr, 0.30, 'GMF−1X'), P(f.gmf + f.fr, 0.30, 'GMF+1X'), P(f.fr, 0.22, '1X')];
          return { peaks, noise: 0.03, broadband: 0.02, envelopePeaks: [] };
        }
      },

      electrical: {
        label: 'Falla eléctrica',
        category: 'Eléctricas',
        icon: 'fa-bolt',
        summary: 'Fuerzas electromagnéticas en motor o generador. La firma típica aparece en 2×LF y sus armónicos.',
        typical: '2×LF y 4×LF, con 1X estable; desaparece al cortar la energía.',
        atypical: '6×LF, bandas laterales, ruido y dependencia de la carga.',
        actions: 'Revisar estator, rotor, entrehierro, aislamiento, alimentación y carga.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.lf2, 1.0, '2×LF'), P(2 * f.lf2, 0.55, '4×LF'), P(3 * f.lf2, 0.30, '6×LF'), ...(f.lf2 > f.fr * 1.05 ? [P(f.lf2 - f.fr, 0.22, '2×LF−1X')] : []), P(f.lf2 + f.fr, 0.22, '2×LF+1X'), P(f.fr, 0.20, '1X')]
            : [P(f.lf2, 0.85, '2×LF'), P(2 * f.lf2, 0.40, '4×LF'), P(3 * f.lf2, 0.18, '6×LF'), P(f.fr, 0.22, '1X')];
          return { peaks, noise: 0.03, broadband: 0.01, envelopePeaks: [] };
        }
      },

      cavitation: {
        label: 'Cavitación',
        category: 'Proceso',
        icon: 'fa-water',
        summary: 'Vaporización local en una bomba. Las burbujas implosionan y generan energía de banda ancha.',
        typical: 'Ruido ancho de alta frecuencia, sin picos discretos dominantes.',
        atypical: 'Energía broadband con 1X residual y variación con caudal y succión.',
        actions: 'Revisar NPSH, succión, filtros, caudal, válvulas y condición del impulsor.',
        peaks: (f, pattern) => {
          const peaks = pattern === 'atypical'
            ? [P(f.fr, 0.12, '1X residual'), P(2 * f.fr, 0.06, '2X residual'), P(3 * f.fr, 0.04, '3X residual')]
            : [P(f.fr, 0.18, '1X'), P(2 * f.fr, 0.08, '2X'), P(3 * f.fr, 0.04, '3X')];
          return { peaks, noise: 0.08, broadband: 0.20, envelopePeaks: [] };
        }
      }
    };

    const DEFAULTS = {
      fault: 'unbalance',
      unit: 'vel',
      freq: 'cpm',
      pattern: 'typical',
      rpm: 1780,
      severity: 6,
      noise: 18,
      nb: 8,
      bd: 12.7,
      pd: 39,
      angle: 0,
      teeth: 24,
      belt: 3.5,
      line: 50,
      natural: 1200
    };

    const state = { ...DEFAULTS };
    let spectrumChart = null;
    let envelopeChart = null;
    let catalogFilter = 'Todos';
    let catalogQuery = '';
    let renderTimer = null;
    let waveformChart = null;

    const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
    const num = (id, fallback) => {
      const el = $(id);
      if (!el) return fallback;
      const n = Number(el.value);
      return Number.isFinite(n) ? n : fallback;
    };

    function norm(value) {
      return String(value == null ? '' : value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    }

    const VREF = 10;
    const G0 = 9.80665;
    const UNIT_META = {
      vel: { label: 'Velocidad', short: 'mm/s', dec: 2 },
      acc: { label: 'Aceleración', short: 'g', dec: 3 },
      disp: { label: 'Desplazamiento', short: 'µm', dec: 1 }
    };

    function freqFactor() { return state.freq === 'hz' ? 1 : 60; }
    function freqName() { return state.freq === 'hz' ? 'Hz' : 'CPM'; }
    function freqDec() { return state.freq === 'hz' ? 1 : 0; }

    // Convierte la amplitud de velocidad (mm/s) a la magnitud elegida a una frecuencia dada (Hz).
    function unitFactor(hz) {
      const w = 2 * Math.PI * Math.max(hz, 1);
      if (state.unit === 'acc') return w / (1000 * G0);
      if (state.unit === 'disp') return 1000 / w;
      return 1;
    }

    function toUnitAmp(peak) {
      return peak.amp * VREF * unitFactor(peak.freq);
    }

    function fmtAmp(value) {
      return Number(value).toFixed(UNIT_META[state.unit].dec);
    }

    function toDisplaySpectrum(data) {
      return data.map((p) => ({ x: p.x * freqFactor(), y: p.y * VREF * unitFactor(p.x) }));
    }

    function axisTitle(text) {
      return { display: true, text, color: '#64748B', font: { size: 10 * uiScale() } };
    }

    function fmtHz(value) {
      if (!Number.isFinite(value)) return '—';
      const v = value * freqFactor();
      return v >= 100 ? v.toFixed(0) : v.toFixed(1);
    }


    function niceMax(value) {
      if (value <= 100) return 100;
      const step = value < 1000 ? 50 : 100;
      return Math.min(20000, Math.ceil(value / step) * step);
    }

    function computeFreqs() {
      const fr = state.rpm / 60;
      const ratio = (state.bd / state.pd) * Math.cos((state.angle * Math.PI) / 180);
      const oneMinus = Math.max(0.02, 1 - ratio);
      const onePlus = 1 + ratio;
      const oneMinusSq = Math.max(0.01, 1 - ratio * ratio);

      return {
        fr,
        bpfo: (state.nb / 2) * fr * oneMinus,
        bpfi: (state.nb / 2) * fr * onePlus,
        bsf: (state.pd / (2 * state.bd)) * fr * oneMinusSq,
        ftf: (fr / 2) * oneMinus,
        gmf: state.teeth * fr,
        lf2: 2 * state.line,
        belt: state.belt * fr,
        natural: state.natural
      };
    }

    function axisMax(key, f) {
      switch (key) {
        case 'bearingOuter': return niceMax(5.6 * f.bpfo);
        case 'bearingInner': return niceMax(5.6 * f.bpfi);
        case 'bearingBall': return niceMax(7.0 * f.bsf);
        case 'bearingCage': return niceMax(Math.max(120, 9.0 * f.ftf));
        case 'gear': return niceMax(2.5 * f.gmf);
        case 'belt': return niceMax(3.2 * f.belt);
        case 'resonance': return niceMax(1.5 * f.natural);
        case 'electrical': return niceMax(4.5 * f.lf2);
        case 'cavitation': return niceMax(Math.max(1000, 8 * f.fr));
        case 'oilWhirl': return niceMax(8 * f.fr);
        case 'unbalance': return niceMax(6 * f.fr);
        default: return niceMax(8 * f.fr);
      }
    }

    function pseudoNoise(i, seed) {
      const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
      return v - Math.floor(v);
    }

    function buildSpectrum(profile, maxFreq, points, seed, noiseOverride) {
      const noise = noiseOverride == null ? state.noise : noiseOverride;
      const noiseFloor = 0.008 + 0.05 * noise;
      const broadband = (profile.broadband || 0) * (0.35 + 0.65 * noise);
      const peaks = profile.peaks || [];
      const data = [];

      for (let i = 0; i <= points; i++) {
        const x = (maxFreq * i) / points;
        let y = noiseFloor * (0.35 + 0.65 * pseudoNoise(i, seed));

        for (const p of peaks) {
          if (!p || !Number.isFinite(p.freq) || p.freq <= 0) continue;
          const width = Math.max(0.7, p.freq * 0.006);
          const d = (x - p.freq) / width;
          y += Math.max(0, p.amp) * Math.exp(-0.5 * d * d);
        }

        if (broadband > 0) {
          const hf = x > maxFreq * 0.12 ? 1 : 0.15;
          y += broadband * hf * pseudoNoise(i + 1000, seed + 7);
        }

        data.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(4)) });
      }

      return data;
    }

    function readState() {
      state.fault = $('simFault').value || 'unbalance';
      state.pattern = $('simPattern').value === 'atypical' ? 'atypical' : 'typical';
      state.rpm = clamp(num('simRpm', DEFAULTS.rpm), 100, 12000);
      state.severity = clamp(Math.round(num('simSeverity', DEFAULTS.severity)), 1, 10);
      state.noise = clamp(num('simNoise', DEFAULTS.noise), 0, 100) / 100;
      state.nb = clamp(Math.round(num('simNb', DEFAULTS.nb)), 3, 30);
      state.bd = clamp(num('simBd', DEFAULTS.bd), 1, 100);
      state.pd = clamp(num('simPd', DEFAULTS.pd), 5, 500);
      state.angle = clamp(num('simAngle', DEFAULTS.angle), 0, 45);
      state.teeth = clamp(Math.round(num('simTeeth', DEFAULTS.teeth)), 4, 200);
      state.belt = clamp(num('simBelt', DEFAULTS.belt), 1, 10);
      state.line = num('simLine', DEFAULTS.line) === 60 ? 60 : 50;
      state.natural = clamp(num('simNatural', DEFAULTS.natural), 100, 5000);
    }

    function updateLabels() {
      $('simSeverityLabel').textContent = `${state.severity}/10`;
      $('simNoiseLabel').textContent = `${Math.round(state.noise * 100)}%`;
      const warning = $('geometryWarning');
      if (warning) warning.classList.toggle('hidden', state.pd > state.bd * 1.02);
    }

    function renderKpis(f) {
      const items = [
        { label: '1X', value: f.fr, hint: 'Frecuencia de giro' },
        { label: 'BPFO', value: f.bpfo, hint: 'Pista exterior' },
        { label: 'BPFI', value: f.bpfi, hint: 'Pista interior' },
        { label: 'BSF', value: f.bsf, hint: 'Elemento rodante' },
        { label: 'FTF', value: f.ftf, hint: 'Jaula' },
        { label: 'GMF', value: f.gmf, hint: `${state.teeth} dientes` },
        { label: '2×LF', value: f.lf2, hint: `Red ${state.line} Hz` }
      ];

      $('kpiGrid').innerHTML = items.map((item) => `
        <div class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" title="${item.hint}">
          <div class="text-[9px] font-bold uppercase tracking-wider text-slate-400">${item.label}</div>
          <div class="mt-1 text-lg font-extrabold text-slate-900 mono leading-none">${fmtHz(item.value)}<span class="text-[9px] font-semibold text-slate-400 ml-1">${freqName()}</span></div>
          <div class="text-[9px] text-slate-400 mt-1 leading-tight">${item.hint}</div>
        </div>
      `).join('');
    }


    function renderPeaks(peaks, f) {
      const sorted = [...peaks].sort((a, b) => b.amp - a.amp).slice(0, 10);
      $('peakFreqHead').textContent = freqName();
      $('peakAmpHead').textContent = `Amplitud (${UNIT_META[state.unit].short})`;
      if (!sorted.length) {
        $('peakList').innerHTML = '<tr><td colspan="4" class="py-4 text-center text-slate-400">Sin picos para el caso seleccionado.</td></tr>';
        return;
      }

      $('peakList').innerHTML = sorted.map((p) => {
        const width = Math.min(100, Math.max(5, p.amp * 100));
        return `
          <tr>
            <td class="py-2 pr-2 mono font-semibold text-slate-800">${(p.freq * freqFactor()).toFixed(freqDec())}</td>
            <td class="py-2 pr-2 mono text-slate-500">${(p.freq / f.fr).toFixed(2)}×</td>
            <td class="py-2 pr-2">
              <div class="flex items-center gap-1.5">
                <span class="inline-block w-12 h-1.5 rounded-full bg-blue-100 overflow-hidden"><span class="block h-1.5 rounded-full bg-blue-600" style="width:${width}%"></span></span>
                <span class="mono text-[10px] text-slate-500">${fmtAmp(toUnitAmp(p))}</span>
              </div>
            </td>
            <td class="py-2 text-slate-600">${p.label}</td>
          </tr>
        `;
      }).join('');
    }


    function renderCase(fault, pattern) {
      const atypical = pattern === 'atypical';
      $('faultCase').innerHTML = `
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="text-[9px] font-bold uppercase tracking-wider text-slate-400">${fault.category}</p>
            <h3 class="text-base font-extrabold text-slate-900 leading-tight mt-0.5">${fault.label}</h3>
          </div>
          <span class="shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${atypical ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-blue-50 text-blue-700 border-blue-200'}">
            ${atypical ? 'Atípico' : 'Típico'}
          </span>
        </div>
        <p class="text-xs text-slate-600 leading-relaxed">${fault.summary}</p>
        <div class="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <p class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Firma típica</p>
          <p class="text-[11px] text-slate-600 mt-1 leading-relaxed">${fault.typical}</p>
        </div>
        <div class="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
          <p class="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">Variante atípica</p>
          <p class="text-[11px] text-amber-800/90 mt-1 leading-relaxed">${fault.atypical}</p>
        </div>
        <div class="rounded-lg border border-blue-200 bg-blue-50 p-2.5">
          <p class="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">Acción recomendada</p>
          <p class="text-[11px] text-blue-800/90 mt-1 leading-relaxed">${fault.actions}</p>
        </div>
        ${atypical ? '<p class="text-[10px] text-amber-700 font-semibold leading-relaxed"><i class="fa-solid fa-triangle-exclamation mr-1"></i>El patrón atípico puede coexistir con otra falla. Confirma con fase, tendencia y otras técnicas.</p>' : ''}
      `;
    }

    const harmonicMarkersPlugin = {
      id: 'harmonicMarkers',
      afterDatasetsDraw(chart) {
        const markers = chart.$markers;
        if (!Array.isArray(markers) || !markers.length) return;
        const { ctx, chartArea, scales } = chart;
        const xScale = scales.x;
        if (!xScale || !chartArea) return;
        const t = chartTheme();
        const lineColor = t.isLight ? 'rgba(8, 145, 178, 0.55)' : 'rgba(6, 182, 212, 0.55)';
        const bgPill = t.isLight ? 'rgba(241, 245, 249, 0.92)' : 'rgba(15, 23, 42, 0.88)';
        const txtColor = t.isLight ? '#0369A1' : '#67E8F9';
        const placedX = [];
        ctx.save();
        ctx.font = `700 ${Math.round(9 * uiScale())}px "Geist Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        markers.forEach((m) => {
          const px = xScale.getPixelForValue(m.x);
          if (px < chartArea.left + 8 || px > chartArea.right - 8) return;
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, chartArea.top);
          ctx.lineTo(px, chartArea.bottom);
          ctx.stroke();
          ctx.restore();

          const label = String(m.label || '').slice(0, 14);
          if (!label) return;
          const tw = ctx.measureText(label).width + 8;
          let row = 0;
          while (placedX.some((p) => p.row === row && Math.abs(p.x - px) < (p.w + tw) / 2 + 4)) row++;
          if (row > 2) return;
          placedX.push({ x: px, w: tw, row });
          const py = chartArea.top + 10 + row * 16;
          ctx.fillStyle = bgPill;
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(px - tw / 2, py - 7, tw, 14, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = txtColor;
          ctx.fillText(label, px, py);
        });
        ctx.restore();
      }
    };

    function spectrumConfig() {
      const t = chartTheme();
      return {
        type: 'line',
        plugins: [chartBgPlugin, harmonicMarkersPlugin],
        data: {
          datasets: [
            { label: 'Sano (referencia)', data: [], borderColor: t.refLine, backgroundColor: 'transparent', borderWidth: 1.2, borderDash: [4, 3], pointRadius: 0, tension: 0.15 },
            { label: 'Con falla', data: [], borderColor: t.spectrumFault, backgroundColor: t.spectrumFill, borderWidth: 1.9 * uiScale(), pointRadius: 0, fill: true, tension: 0.15 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: CHART_DPR,
          animation: false,
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: { position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, font: { size: 10 * uiScale(), family: 'Geist' }, color: t.legend } },
            tooltip: {
              callbacks: {
                title: (items) => `${freqName()}: ${Number(items[0].parsed.x).toFixed(freqDec())}`,
                label: (item) => `${item.dataset.label}: ${fmtAmp(item.parsed.y)} ${UNIT_META[state.unit].short}`
              }
            }
          },
          scales: {
            x: { type: 'linear', min: 0, max: 250, title: axisTitle(`Frecuencia (${freqName()})`), ticks: { color: t.tick, font: { size: 9 * uiScale() }, maxTicksLimit: 12 }, grid: { color: t.grid } },
            y: { beginAtZero: true, title: axisTitle(`Amplitud (${UNIT_META[state.unit].short})`), ticks: { color: t.tick, font: { size: 9 * uiScale() } }, grid: { color: t.grid } }
          }
        }
      };
    }


    function envelopeConfig() {
      const t = chartTheme();
      return {
        type: 'line',
        plugins: [chartBgPlugin],
        data: {
          datasets: [
            { label: 'Envolvente', data: [], borderColor: t.envelope, backgroundColor: t.envelopeFill, borderWidth: 1.6 * uiScale(), pointRadius: 0, fill: true, tension: 0.12 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: CHART_DPR,
          animation: false,
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => `${freqName()}: ${Number(items[0].parsed.x).toFixed(freqDec())}`,
                label: (item) => `Envolvente: ${Number(item.parsed.y).toFixed(3)}`
              }
            }
          },
          scales: {
            x: { type: 'linear', min: 0, max: 500, title: axisTitle(`Frecuencia de defecto (${freqName()})`), ticks: { color: t.tick, font: { size: 9 * uiScale() }, maxTicksLimit: 12 }, grid: { color: t.grid } },
            y: { beginAtZero: true, title: axisTitle('Amplitud demodulada (relativa)'), ticks: { color: t.tick, font: { size: 9 * uiScale() } }, grid: { color: t.grid } }
          }
        }
      };
    }

    function waveformConfig() {
      const t = chartTheme();
      return {
        type: 'line',
        plugins: [chartBgPlugin],
        data: {
          datasets: [
            { label: 'Señal', data: [], borderColor: t.waveform, backgroundColor: 'transparent', borderWidth: 1.4 * uiScale(), pointRadius: 0, tension: 0 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: CHART_DPR,
          animation: false,
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => `t = ${Number(items[0].parsed.x).toFixed(2)} ms`,
                label: (item) => `${fmtAmp(item.parsed.y)} ${UNIT_META[state.unit].short}`
              }
            }
          },
          scales: {
            x: { type: 'linear', min: 0, max: 100, title: axisTitle('Tiempo (ms)'), ticks: { color: t.tick, font: { size: 9 * uiScale() }, maxTicksLimit: 10 }, grid: { color: t.grid } },
            y: { title: axisTitle('Amplitud (mm/s)'), ticks: { color: t.tick, font: { size: 9 * uiScale() } }, grid: { color: t.grid } }
          }
        }
      };
    }


    function renderSpectrum(healthyData, faultData, maxX, fault, pattern, markers = []) {
      if (!window.Chart) {
        $('spectrumChart').parentElement.innerHTML = '<div class="h-full flex items-center justify-center text-xs text-rose-600 font-semibold">No se pudo cargar Chart.js. Revisa la conexión a Internet.</div>';
        return;
      }

      if (!spectrumChart) {
        spectrumChart = new window.Chart($('spectrumChart').getContext('2d'), spectrumConfig());
      }

      const t = chartTheme();
      const color = t.isLight
        ? (state.severity >= 8 ? '#E11D48' : (state.severity >= 5 ? '#D97706' : '#1D4ED8'))
        : (state.severity >= 8 ? '#FB7185' : '#FA8072');
      spectrumChart.$markers = markers;
      spectrumChart.data.datasets[0].data = healthyData;
      spectrumChart.data.datasets[1].data = faultData;
      spectrumChart.data.datasets[1].borderColor = color;
      spectrumChart.data.datasets[1].backgroundColor = t.spectrumFill;
      spectrumChart.options.scales.x.max = maxX;
      spectrumChart.options.scales.x.title.text = `Frecuencia (${freqName()})`;
      spectrumChart.options.scales.y.title.text = `Amplitud (${UNIT_META[state.unit].short})`;
      spectrumChart.update('none');

      $('spectrumSubtitle').textContent = `${fault.label} · patrón ${pattern === 'atypical' ? 'atípico' : 'típico'} · ${state.rpm} RPM · ${UNIT_META[state.unit].label} · ${freqName()} · severidad ${state.severity}/10`;
      $('simStatusBadge').innerHTML = `<i class="fa-solid fa-circle-info"></i> ${fault.label} · ${pattern === 'atypical' ? 'atípico' : 'típico'}`;
    }


        let orbitChart = null;

    function orbitConfig() {
      const t = chartTheme();
      return {
        type: 'scatter',
        plugins: [chartBgPlugin],
        data: {
          datasets: [
            { label: 'Órbita', data: [], showLine: true, borderColor: t.orbit, backgroundColor: 'transparent', borderWidth: 1.8 * uiScale(), pointRadius: 0, tension: 0 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: CHART_DPR,
          animation: false,
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: {
            x: { type: 'linear', min: -1.8, max: 1.8, title: axisTitle('Sonda X (relativa)'), ticks: { color: t.tick, font: { size: 9 * uiScale() } }, grid: { color: t.grid } },
            y: { type: 'linear', min: -1.8, max: 1.8, title: axisTitle('Sonda Y (relativa)'), ticks: { color: t.tick, font: { size: 9 * uiScale() } }, grid: { color: t.grid } }
          }
        }
      };
    }

    function orbitFor(fault) {
      if (fault === 'healthy') return HEALTHY_ORBIT;
      const direct = KNOWLEDGE.find((e) => e.simFault === fault && e.orbit && Array.isArray(e.orbit.components));
      if (direct) return direct.orbit;
      if (fault.startsWith('bearing')) return KNOWLEDGE.find((e) => e.key === 'rodamiento').orbit;
      return HEALTHY_ORBIT;
    }

    function renderOrbit() {
      if (!window.Chart || !$('orbitChart')) return;
      const orbit = orbitFor(state.fault);
      const scale = state.fault === 'healthy' ? 1 : 0.35 + 0.65 * (state.severity / 10);
      if (!orbitChart) {
        orbitChart = new window.Chart($('orbitChart').getContext('2d'), orbitConfig());
      }
      orbitChart.data.datasets[0].data = orbitPoints(orbit.components, scale, 6, 720);
      orbitChart.update('none');
      $('orbitShape').textContent = orbit.shape;
      $('orbitDesc').textContent = orbit.description;
      $('orbitMachines').innerHTML = orbit.machines
        .map((m) => `<span class="rounded-full bg-slate-50 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">${m}</span>`)
        .join('');
    }
    function renderEnvelope(profile, f, fault) {
      const card = $('envelopeCard');
      const peaks = profile.envelopePeaks || [];
      if (!peaks.length) {
        card.classList.add('hidden');
        return;
      }

      card.classList.remove('hidden');
      const k = 0.35 + 0.65 * (state.severity / 10);
      const scaled = peaks.map((p) => ({ ...p, amp: p.amp * k }));
      const envMax = niceMax(Math.max(4.5 * f.bpfo, 4.5 * f.bpfi, 5.5 * f.bsf, 8 * f.ftf, 120));
      const data = buildSpectrum({ peaks: scaled, noise: 0.008, broadband: 0 }, envMax, 900, 29, 0.02)
        .map((p) => ({ x: p.x * freqFactor(), y: p.y }));

      if (!window.Chart) return;
      if (!envelopeChart) {
        envelopeChart = new window.Chart($('envelopeChart').getContext('2d'), envelopeConfig());
      }

      envelopeChart.data.datasets[0].data = data;
      envelopeChart.options.scales.x.max = envMax * freqFactor();
      envelopeChart.options.scales.x.title.text = `Frecuencia de defecto (${freqName()})`;
      envelopeChart.update('none');
      $('envFaultLabel').innerHTML = `<i class="fa-solid fa-circle-nodes"></i> ${fault.label}`;
    }


    function buildWaveform(peaks, fr) {
      const duration = Math.min(0.6, Math.max(0.05, 2 / Math.max(fr, 1)));
      const comps = peaks
        .filter((p) => p.amp > 0.01 && p.freq > 0)
        .map((p, i) => ({ f: p.freq, a: toUnitAmp(p), phi: ((i * 0.618034) % 1) * 2 * Math.PI }));
      const total = comps.reduce((s, c) => s + c.a, 0) || 1;
      const N = 1000;
      const data = [];
      for (let i = 0; i <= N; i++) {
        const t = (duration * i) / N;
        let y = 0;
        for (const c of comps) y += c.a * Math.sin(2 * Math.PI * c.f * t + c.phi);
        y += total * (0.03 + 0.12 * state.noise) * (2 * pseudoNoise(i, 41) - 1);
        data.push({ x: Number((t * 1000).toFixed(3)), y: Number(y.toFixed(6)) });
      }
      return { data, duration };
    }

    function renderWaveform(peaks, f) {
      if (!window.Chart) return;
      if (!waveformChart) {
        waveformChart = new window.Chart($('waveformChart').getContext('2d'), waveformConfig());
      }
      const wave = buildWaveform(peaks, f.fr);
      waveformChart.data.datasets[0].data = wave.data;
      waveformChart.options.scales.x.max = wave.duration * 1000;
      waveformChart.options.scales.y.title.text = `${UNIT_META[state.unit].label} (${UNIT_META[state.unit].short})`;
      waveformChart.update('none');
      $('waveLabel').textContent = `${UNIT_META[state.unit].label} · ventana ${(wave.duration * 1000).toFixed(0)} ms`;
    }

    function updateUnitControls() {
      document.querySelectorAll('[data-unit]').forEach((b) => {
        const on = b.dataset.unit === state.unit;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      document.querySelectorAll('[data-freq]').forEach((b) => {
        const on = b.dataset.freq === state.freq;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
    }

    function renderAll() {
      if (!window.Chart) {
        if ($('tab-sim').classList.contains('hidden')) return;
        loadChart().then(renderAll).catch(() => {
          $('spectrumChart').parentElement.innerHTML = '<div class="h-full flex items-center justify-center text-xs text-rose-600 font-semibold">No se pudo cargar Chart.js. Revisa la conexión a Internet.</div>';
        });
        return;
      }
      readState();
      updateLabels();
      updateUnitControls();

      const f = computeFreqs();
      const fault = FAULTS[state.fault] || FAULTS.healthy;
      const pattern = state.pattern;
      const k = state.fault === 'healthy' ? 1 : 0.30 + 0.70 * (state.severity / 10);
      const profile = fault.peaks(f, pattern);
      const scaledPeaks = profile.peaks.map((p) => ({ ...p, amp: p.amp * k }));
      const scaledProfile = { ...profile, peaks: scaledPeaks };
      const maxFreq = axisMax(state.fault, f);
      const points = Math.max(1000, Math.min(2200, Math.round(maxFreq * 1.5)));

      const healthyProfile = FAULTS.healthy.peaks(f, 'typical');
      const healthyData = toDisplaySpectrum(buildSpectrum(healthyProfile, maxFreq, points, 3));
      const faultData = toDisplaySpectrum(buildSpectrum(scaledProfile, maxFreq, points, 11));

      const markers = [];
      const seenLabels = new Set();
      scaledPeaks
        .filter((p) => p.label && p.freq > 0)
        .sort((a, b) => b.amp - a.amp)
        .forEach((p) => {
          if (markers.length >= 6 || seenLabels.has(p.label)) return;
          seenLabels.add(p.label);
          markers.push({ x: p.freq * freqFactor(), label: p.label });
        });

      renderKpis(f);
      renderPeaks(scaledPeaks, f);
      renderCase(fault, pattern);
      renderSpectrum(healthyData, faultData, maxFreq * freqFactor(), fault, pattern, markers);
      renderWaveform(scaledPeaks, f);
      renderOrbit();
      renderEnvelope(scaledProfile, f, fault);
    }


    function rebuildChartsForTv() {
      [spectrumChart, envelopeChart, waveformChart, orbitChart].forEach((chart) => {
        if (chart) chart.destroy();
      });
      spectrumChart = null;
      envelopeChart = null;
      waveformChart = null;
      orbitChart = null;
      renderAll();
    }

    new MutationObserver(() => {
      if (!$('tab-sim').classList.contains('hidden')) rebuildChartsForTv();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    function scheduleRender() {
      if (renderTimer) clearTimeout(renderTimer);
      renderTimer = setTimeout(renderAll, 120);
    }

    function setControlValues(values) {
      $('simFault').value = values.fault;
      $('simPattern').value = values.pattern;
      $('simRpm').value = values.rpm;
      $('simSeverity').value = values.severity;
      $('simNoise').value = values.noise;
      $('simNb').value = values.nb;
      $('simBd').value = values.bd;
      $('simPd').value = values.pd;
      $('simAngle').value = values.angle;
      $('simTeeth').value = values.teeth;
      $('simBelt').value = values.belt;
      $('simLine').value = values.line;
      $('simNatural').value = values.natural;
    }

    function setTab(name, initial = false) {
      const panels = { conceptos: 'tab-conceptos', glosario: 'tab-glosario', maquinas: 'tab-maquinas', componentes: 'tab-componentes', buscar: 'tab-buscar', sim: 'tab-sim', catalog: 'tab-catalog', docs: 'tab-docs' };
      Object.entries(panels).forEach(([key, id]) => {
        const panel = $(id);
        if (panel) panel.classList.toggle('hidden', key !== name);
      });

      document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === name);
      });

      if (name === 'sim') {
        requestAnimationFrame(() => {
          renderAll();
          if (spectrumChart) spectrumChart.resize();
          if (envelopeChart) envelopeChart.resize();
        });
      }

      if (!initial) {
        const target = $('tabs');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      try {
        history.replaceState(null, '', name === 'conceptos' ? '#' : `#${name}`);
      } catch (e) {}
    }

    function renderPresets() {
      const keys = ['unbalance', 'misalignment', 'looseness', 'bearingOuter', 'bearingInner', 'bearingBall', 'gear', 'electrical', 'cavitation'];
      $('presetChips').innerHTML = keys.map((key) => `
        <button type="button" data-preset="${key}" class="rounded-full border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 px-2.5 py-1 text-[10px] font-semibold text-slate-600 hover:text-blue-700 transition">
          ${FAULTS[key].label}
        </button>
      `).join('');
    }

    function categoryStyle(category) {
      const map = {
        Referencia: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        Mecánicas: 'bg-blue-50 text-blue-700 border-blue-200',
        Rodamientos: 'bg-purple-50 text-purple-700 border-purple-200',
        Engranajes: 'bg-cyan-50 text-cyan-700 border-cyan-200',
        Eléctricas: 'bg-amber-50 text-amber-700 border-amber-200',
        Proceso: 'bg-rose-50 text-rose-700 border-rose-200'
      };
      return map[category] || 'bg-slate-100 text-slate-600 border-slate-200';
    }

    function renderCatalogFilters() {
      const categories = ['Todos', 'Referencia', 'Mecánicas', 'Rodamientos', 'Engranajes', 'Eléctricas', 'Proceso'];
      $('catalogFilters').innerHTML = categories.map((cat) => `
        <button type="button" class="filter-btn ${cat === catalogFilter ? 'active' : ''}" data-cat="${cat}">
          ${cat}
        </button>
      `).join('');
    }

    function renderCatalog() {
      const query = norm(catalogQuery);
      const entries = Object.entries(FAULTS).filter(([, fault]) => {
        if (catalogFilter !== 'Todos' && fault.category !== catalogFilter) return false;
        if (!query) return true;
        const haystack = norm(`${fault.label} ${fault.category} ${fault.summary} ${fault.typical} ${fault.atypical} ${fault.actions}`);
        return haystack.includes(query);
      });

      if (query) {
        const score = (fault) => (norm(fault.label).includes(query) ? 2 : 0) + (norm(fault.category).includes(query) ? 1 : 0);
        entries.sort((a, b) => score(b[1]) - score(a[1]));
      }

      $('catalogEmpty').classList.toggle('hidden', entries.length > 0);

      $('faultCatalog').innerHTML = entries.map(([key, fault]) => `
        <article class="glass-card rounded-xl p-4 flex flex-col">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-lg ${categoryStyle(fault.category)} border flex items-center justify-center text-xs">
                <i class="fa-solid ${fault.icon}"></i>
              </div>
              <div>
                <h3 class="text-[13px] font-extrabold text-slate-900 leading-tight">${fault.label}</h3>
                <span class="inline-block mt-1 rounded-full border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${categoryStyle(fault.category)}">${fault.category}</span>
              </div>
            </div>
          </div>

          <p class="text-[11px] text-slate-500 mt-3 leading-relaxed">${fault.summary}</p>

          <div class="mt-3 space-y-1.5 text-[10px] leading-relaxed">
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p class="font-extrabold uppercase tracking-wider text-slate-500 text-[9px]">Típico</p>
              <p class="text-slate-600 mt-0.5">${fault.typical}</p>
            </div>
            <div class="rounded-lg border border-amber-200 bg-amber-50 p-2">
              <p class="font-extrabold uppercase tracking-wider text-amber-700 text-[9px]">Atípico</p>
              <p class="text-amber-800/90 mt-0.5">${fault.atypical}</p>
            </div>
            <div class="rounded-lg border border-blue-200 bg-blue-50 p-2">
              <p class="font-extrabold uppercase tracking-wider text-blue-700 text-[9px]">Acción</p>
              <p class="text-blue-800/90 mt-0.5">${fault.actions}</p>
            </div>
          </div>

          <div class="mt-3 pt-3 border-t border-slate-200 flex flex-wrap gap-1.5">
            <button type="button" data-sim-fault="${key}" data-sim-pattern="typical" class="flex-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold px-2 py-1.5 transition">
              <i class="fa-solid fa-play mr-1"></i> Simular típico
            </button>
            <button type="button" data-sim-fault="${key}" data-sim-pattern="atypical" class="flex-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-bold px-2 py-1.5 transition">
              <i class="fa-solid fa-shuffle mr-1"></i> Simular atípico
            </button>
          </div>
        </article>
      `).join('');
    }

    function downloadSpectrum() {
      if (!spectrumChart) {
        renderAll();
        if (!spectrumChart) return;
      }
      const link = document.createElement('a');
      link.download = `espectro-${state.fault}-${state.pattern}.png`;
      link.href = spectrumChart.toBase64Image('image/png', 1);
      link.click();
    }

    function bindEvents() {      document.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => setTab(btn.dataset.tab));
      });

      document.querySelectorAll('[data-goto]').forEach((btn) => {
        btn.addEventListener('click', () => setTab(btn.dataset.goto));
      });

      const simInputs = ['simFault', 'simPattern', 'simRpm', 'simSeverity', 'simNoise', 'simNb', 'simBd', 'simPd', 'simAngle', 'simTeeth', 'simBelt', 'simLine', 'simNatural'];
      simInputs.forEach((id) => {
        const el = $(id);
        if (!el) return;
        el.addEventListener('input', () => { if (!$('tab-sim').classList.contains('hidden')) scheduleRender(); });
        el.addEventListener('change', () => { if (!$('tab-sim').classList.contains('hidden')) renderAll(); });
      });

      $('simRun').addEventListener('click', renderAll);
      $('simReset').addEventListener('click', () => {
        if (renderTimer) clearTimeout(renderTimer);
        setControlValues(DEFAULTS);
        renderAll();
      });
      document.getElementById('orbitSearch').addEventListener('click', () => {
        const entry = KNOWLEDGE.find((e) => e.simFault === state.fault) || KNOWLEDGE.find((e) => e.key === 'rodamiento');
        document.dispatchEvent(new CustomEvent('biblioteca-open-search', { detail: { query: entry ? entry.title : '' } }));
      });
      $('simDownload').addEventListener('click', downloadSpectrum);
      document.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => { state.unit = b.dataset.unit; renderAll(); }));
      document.querySelectorAll('[data-freq]').forEach((b) => b.addEventListener('click', () => { state.freq = b.dataset.freq; renderAll(); }));

      $('presetChips').addEventListener('click', (event) => {
        const btn = event.target.closest('[data-preset]');
        if (!btn) return;
        $('simFault').value = btn.dataset.preset;
        renderAll();
      });

      $('catalogFilters').addEventListener('click', (event) => {
        const btn = event.target.closest('[data-cat]');
        if (!btn) return;
        catalogFilter = btn.dataset.cat;
        renderCatalogFilters();
        renderCatalog();
      });

      let catalogTimer = null;
      $('catalogSearch').addEventListener('input', (event) => {
        catalogQuery = event.target.value;
        clearTimeout(catalogTimer);
        catalogTimer = setTimeout(renderCatalog, 150);
      });

      $('faultCatalog').addEventListener('click', (event) => {
        const btn = event.target.closest('[data-sim-fault]');
        if (!btn) return;
        $('simFault').value = btn.dataset.simFault;
        $('simPattern').value = btn.dataset.simPattern || 'typical';
        setTab('sim');
      });
    }

    function parseInitialTab() {
      const hash = String(window.location.hash || '').replace('#', '').toLowerCase();
      if (hash.includes('sim')) return 'sim';
      if (hash.includes('curso') || hash.includes('concepto')) return 'conceptos';
      if (hash.includes('glosario')) return 'glosario';
      if (hash.includes('componentes') || hash.includes('rodamiento')) return 'componentes';
      if (hash.includes('maquina')) return 'maquinas';
      if (hash.includes('buscar')) return 'buscar';
      if (hash.includes('catalog') || hash.includes('catalogo')) return 'catalog';
      if (hash.includes('docs') || hash.includes('guia')) return 'docs';
      return 'conceptos';
    }

    renderPresets();
    renderCatalogFilters();
    renderCatalog();
    bindEvents();
    document.addEventListener('biblioteca-open-sim', (event) => {
      const fault = event.detail && event.detail.fault;
      if (fault) $('simFault').value = fault;
      setTab('sim');
      renderAll();
    });
    document.addEventListener('moncon-tv-change', () => {
      if (!$('tab-sim').classList.contains('hidden')) rebuildChartsForTv();
    });
    window.bibliotecaSetTab = (name) => setTab(name);
    setTab(parseInitialTab(), true);
