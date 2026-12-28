# Guía de Estilo HMI — MONCON Suite (Mina Los Colorados)

Referencia normativa y visual para todas las pantallas de la suite MONCON, basada en **ANSI/ISA-101.01** (interfaces de monitoreo de alto desempeño), **ANSI/ISA-18.2 / IEC 62682** (gestión de alarmas), **WCAG 2.2 nivel AA** (accesibilidad y contraste) y criterios técnicos **ISO 20816-3 / 20816-9**, **ISO 4406 / ASTM D7720** e **ISO 18434-1 / NETA ΔT**.

## 1. Filosofía ANSI/ISA-101.01 y Jerarquía de Pantallas

- **Fondo neutro, color solo para anomalías**: la interfaz vive en grises técnicos y un acento azul petróleo apagado para controles de navegación/IA. El color saturado se reserva estrictamente para condiciones anormales (Precaución, Alerta, Crítico).
- **Jerarquía de 4 niveles**:
  - **Nivel 1 — Panorama de Planta**: Portal (`index.html`) y Modo TV (`html.tv-mode`). Elemento central: Mapa de Calor Área × últimas 8 semanas PMS, fila de KPIs sobrios, lista de alarmas por prioridad y tarjeta de Propuestas de Pancha.
  - **Nivel 2 — Área**: Mapa de Planta (`mapa-planta.html`), Control de Ciclos (`ciclos.html`), Control SAP (`control-sap.html`).
  - **Nivel 3 — Equipo**: Centro 360° (`centro-operaciones.html`), Mediciones TAG (`mediciones-tag.html`), Análisis de Aceite (`analisis-aceite.html`), Sensores Dynamox (`sensores-dynamox.html`), Terreno (`terreno.html`).
  - **Nivel 4 — Diagnóstico y Respaldo**: Espectros IA (`espectros-ia.html`), Informes OM (`informes-om.html`), Hallazgos (`hallazgos.html`), Biblioteca Técnica (`biblioteca.html`).

## 2. Paleta de Color (Tokens en `css/theme.css`)

> Desde la rama `tremor` la suite usa un solo tema, Tremor claro/oscuro, y los tokens viven en `css/tremor.css`; `css/theme.css` ya no existe. Esta tabla describe la hoja anterior y se conserva como referencia de los criterios ISA-101.

### Modo Sala de Control (`[data-theme="dark"]`)
| Token | Valor | Uso |
|---|---|---|
| `--mp-bg` | `#111827` | Fondo base menos negro para turnos largos |
| `--mp-surface` | `#1b2433` | Tarjetas y paneles |
| `--mp-surface-2` | `#243044` | Encabezados de tabla, modales, controles elevados |
| `--mp-border` | `#2a3444` | Bordes estructurales |
| `--mp-text` | `#e5e7eb` | Texto principal |
| `--mp-text-muted` | `#9aa4b2` | Texto secundario / etiquetas |
| `--mp-accent` | `#3b6e8f` | Acento interactivo (botones, foco, IA) — nunca marca estado |
| `--mp-accent-text` | `#9cc3dc` | Texto o icono de acento sobre fondo oscuro (contraste ≥ 4.5:1) |
| `--status-info` | `#38bdf8` | Información operativa (separado de `--mp-accent`) |

### Modo Terreno (`[data-theme="light"]`)
| Token | Valor | Uso |
|---|---|---|
| `--mp-bg` | `#f1f5f9` | Fondo base de alto contraste bajo sol |
| `--mp-surface` | `#ffffff` | Tarjetas |
| `--mp-border` | `#d5dce5` | Bordes |
| `--mp-text` | `#0f172a` | Texto principal |
| `--mp-text-muted` | `#475569` | Texto secundario |
| `--mp-accent` | `#2c5a75` | Acento azul petróleo (nunca marca estado) |
| `--status-info` | `#0369a1` | Información operativa |

## 3. Semáforo Único (Forma + Color + Texto)

Ningún indicador depende solo del color. Todos combinan forma, texto y color:

| Nivel | Forma | Clase CSS | Modo Sala (oscuro) | Modo Terreno (claro) | Uso técnico |
|---|---|---|---|---|---|
| **Normal** | `✔️` | `.mp-chip--ok` | `#34D399` / sólido `#22C55E` | `#047857` / sólido `#15803D` | Zona A ISO 20816, aceite/ΔT normal |
| **Precaución** | `◆` | `.mp-chip--caution` | `#FDE047` (texto `#422006`) | Fondo sólido `#FACC15` + texto `#422006` | Zona B ISO 20816, hallazgo MEDIA, +1 código ISO 4406, ΔT 10–20 °C |
| **Alerta** | `▲` | `.mp-chip--warn` | `#FB923C` (texto `#431407`) | `#C2410C` / sólido `#F97316` | Zona C ISO 20816, hallazgo ALTA, +2 códigos ISO 4406, ΔT 21–40 °C |
| **Crítico** | `●` | `.mp-chip--crit` | `#EF4444` / sólido `#DC2626` (texto `#FFFFFF`) | `#B91C1C` / sólido `#DC2626` | Zona D ISO 20816, hallazgo CRÍTICA, ≥+3 códigos ISO 4406, ΔT > 40 °C |
| **Detenido / Sin dato** | `■` | `.mp-chip--nodata` | `#94A3B8` con patrón rayado en mapa de calor | `#475569` con patrón rayado | Stand By, F/S o sin mediciones (nunca se muestra como sano) |

> **Escala de días sin medir**: los días transcurridos desde la última medición (Ciclos, Dynamox) usan una barra de progreso de **un solo tono** (`--mp-accent`) y nunca el semáforo de condición de máquina.

## 4. Gestión de Alarmas (ANSI/ISA-18.2 e IEC 62682)

- **Máximo 3 prioridades activas**: Crítica (P1), Alerta (P2), Precaución (P3).
- **Parpadeo controlado**: solo las alarmas **críticas nuevas sin reconocer** (`.mp-chip--crit.mp-alarm--unack`) presentan pulso suave; al reconocerla queda fija y al normalizarse desaparece. Alerta y Precaución **nunca** parpadean. Con `prefers-reduced-motion: reduce` nada parpadea.
- **Anti-avalancha**: las alarmas se agrupan por equipo `MH` (un equipo con varios puntos fuera de rango genera 1 alarma consolidada con el peor punto).
- **Trazabilidad**: reconocimiento y supresión temporal (con motivo y vencimiento) se persisten en `moncon_alarmas_estado_v1`.

## 5. Accesibilidad WCAG 2.2 Nivel AA y Fluidez

- Contraste mínimo **4.5:1** en texto normal y **3:1** en texto grande, iconos y gráficos.
- Controles interactivos de al menos **44 × 44 px** en Modo Terreno y pantallas móviles (`< 768 px`).
- Barra de navegación **sólida** (sin transparencia ni `backdrop-filter` que deje ver texto detrás) y menú hamburguesa en `< 768 px`.
- Estados de carga mediante **esqueletos** o `—` neutro (jamás `0` ni chips de color antes de recibir los datos reales).
- Fechas en formato `dd-mm-aaaa` calculadas en `America/Santiago`.
