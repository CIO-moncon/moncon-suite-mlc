#!/usr/bin/env python3
"""
rul_compartido.py — Copia en Python del RUL y de los límites ISO de MONCON
---------------------------------------------------------------------------
Réplica exacta (solo biblioteca estándar) de:
  - js/decision-rul.js        → tendencia(), calcular_rul()  (calcularRul)
  - js/umbrales-norma.js      → resolver_limites_vibracion_equipo() (con los
                                umbrales propios limitesIsoEquipo)
  - js/centro-operaciones.js  → construir_series_vibracion()  (buildCrossSeries,
                                parte vibración: una serie por punto + eje y el
                                máximo global del equipo por fecha)
El análisis nocturno la usa para que `rulDias` sea el mismo número que muestra
el Centro 360°. tests/rul-compartido-python.test.mjs compara ambas versiones.

Uso por línea de comandos (para el test cruzado):
  echo '{"pts":[{"ms":..,"val":..}],"umbral":7.1,"ahora":..}' | python3 rul_compartido.py rul
"""

from __future__ import annotations

import datetime
import json
import math
import re
import sys
from typing import Any

DIA = 86400000
PENDIENTE_MIN_RUL = 0.005  # unidad por día
VENTANA_RUL = 8

LIMITES_ISO_20816 = {
    "grupo2": {
        "rigido": {"ab": 1.4, "bc": 2.8, "cd": 4.5, "norma": "ISO 20816-3 (grupo 2 · soporte rígido)"},
        "flexible": {"ab": 2.3, "bc": 4.5, "cd": 7.1, "norma": "ISO 20816-3 (grupo 2 · soporte flexible)"},
    },
    "grupo1": {
        "rigido": {"ab": 2.3, "bc": 4.5, "cd": 7.1, "norma": "ISO 20816-3 (grupo 1 · soporte rígido)"},
        "flexible": {"ab": 3.5, "bc": 7.1, "cd": 11.0, "norma": "ISO 20816-3 (grupo 1 · soporte flexible)"},
    },
    "reductor": {
        "rigido": {"ab": 2.8, "bc": 4.5, "cd": 7.5, "norma": "ISO 20816-9 (reductor / caja de engranajes)"},
        "flexible": {"ab": 2.8, "bc": 4.5, "cd": 7.5, "norma": "ISO 20816-9 (reductor / HPGR)"},
    },
}


def js_round(x: float) -> int:
    """Math.round de JavaScript (mitades hacia +∞), no el redondeo bancario."""
    return int(math.floor(x + 0.5))


LIMITE_ISO_EQUIPO_MAX = 50


def _numero_limite(v: Any) -> float | None:
    """Copia de numeroLimite (js/umbrales-norma.js): número o texto '4,5'."""
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else None
    if not isinstance(v, str):
        return None
    t = v.strip().replace(",", ".", 1)
    if not re.match(r"^\d+(\.\d+)?$", t):
        return None
    n = float(t)
    return n if math.isfinite(n) else None


def normalizar_limites_iso_equipo(raw: Any) -> dict[str, Any] | None:
    """activos_criticos/{mh}/limitesIsoEquipo validado (normalizarLimitesIsoEquipo de JS):
    0 < B/C < C/D <= 50 mm/s, a 2 decimales; None si falta, es inválido o activo es False."""
    if not isinstance(raw, dict) or raw.get("activo") is False:
        return None
    bc0 = _numero_limite(raw.get("bc"))
    cd0 = _numero_limite(raw.get("cd"))
    if bc0 is None or cd0 is None:
        return None
    bc = js_round(bc0 * 100) / 100
    cd = js_round(cd0 * 100) / 100
    if not (bc > 0) or not (cd > bc) or cd > LIMITE_ISO_EQUIPO_MAX:
        return None
    return {"bc": bc, "cd": cd, "autor": str(raw.get("autor") or ""), "fecha": str(raw.get("fecha") or "")}


def _limites_iso_por_grupo(ficha: dict[str, Any]) -> dict[str, Any]:
    txt = " ".join(str(ficha.get(k) or "") for k in ("tipo", "tipoEquipo", "descripcion", "nombre")).lower()
    if re.search(r"reductor|planetario|hpgr|engranaj|caja\s+de\s+eng", txt):
        return {**LIMITES_ISO_20816["reductor"]["rigido"], "grupo": "reductor", "soporte": "rigido"}
    grupo_raw = str(ficha.get("grupoIso") or ficha.get("isoGrupo") or "").lower()
    soporte_raw = str(ficha.get("soporteIso") or ficha.get("isoSoporte") or "").lower()
    grupo = "grupo1" if "1" in grupo_raw else ("grupo2" if "2" in grupo_raw else "")
    if not grupo:
        grupo = "grupo1" if re.search(r"chancad|molino|hpgr|correa\s+principal|harnero\s+prim", txt) else "grupo2"
    soporte = "flexible" if "flex" in soporte_raw else "rigido"
    return {**LIMITES_ISO_20816[grupo][soporte], "grupo": grupo, "soporte": soporte}


def resolver_limites_vibracion_equipo(ficha: dict[str, Any] | None) -> dict[str, Any]:
    """Límites ISO del equipo; limitesIsoEquipo (umbrales propios) manda sobre grupo y soporte."""
    ficha = ficha if isinstance(ficha, dict) else {}
    base = _limites_iso_por_grupo(ficha)
    propio = normalizar_limites_iso_equipo(ficha.get("limitesIsoEquipo"))
    if not propio:
        return base
    ab = base["ab"] if base["ab"] < propio["bc"] else js_round(propio["bc"] * 50) / 100
    return {
        **base,
        "ab": ab,
        "bc": propio["bc"],
        "cd": propio["cd"],
        "norma": f"{base['norma']} · B/C y C/D propios del equipo",
        "porEquipo": True,
        "autorLimites": propio["autor"],
        "fechaLimites": propio["fecha"],
    }


def tendencia(pts: list[dict[str, float]], ventana: int = VENTANA_RUL) -> dict[str, Any] | None:
    p = [q for q in (pts or []) if isinstance(q, dict) and _finito(q.get("ms")) and _finito(q.get("val"))]
    p.sort(key=lambda q: q["ms"])
    p = p[-ventana:]
    n = len(p)
    if not n:
        return None
    ultimo = p[-1]
    if n < 2:
        return {"n": n, "ultimo": ultimo, "pendiente": 0.0, "r2": 0.0}
    t0 = p[0]["ms"]
    xs = [(q["ms"] - t0) / DIA for q in p]
    ys = [float(q["val"]) for q in p]
    sx = sum(xs)
    sy = sum(ys)
    sxy = sum(x * y for x, y in zip(xs, ys))
    sxx = sum(x * x for x in xs)
    den = n * sxx - sx * sx
    if not den:
        return {"n": n, "ultimo": ultimo, "pendiente": 0.0, "r2": 0.0}
    m = (n * sxy - sx * sy) / den
    b = (sy - m * sx) / n
    my = sy / n
    ss_t = sum((y - my) ** 2 for y in ys)
    ss_r = sum((y - (b + m * x)) ** 2 for x, y in zip(xs, ys))
    return {"n": n, "ultimo": ultimo, "pendiente": m, "r2": max(0.0, 1 - ss_r / ss_t) if ss_t > 0 else 0.0}


def calcular_rul(pts: list[dict[str, float]], umbral: float, ahora: float, ventana: int = VENTANA_RUL,
                 pendiente_min: float = PENDIENTE_MIN_RUL) -> dict[str, Any] | None:
    """Igual que calcularRul de js/decision-rul.js. `dias` cuenta desde `ahora`
    (None = no sube, en vez de Infinity)."""
    t = tendencia(pts, ventana)
    if not t or not _finito(umbral):
        return None
    u = float(umbral)
    antig = max(0.0, (ahora - t["ultimo"]["ms"]) / DIA)
    superado = float(t["ultimo"]["val"]) > u
    sube = t["pendiente"] > pendiente_min
    dias_desde_ultimo = None
    dias = None
    ya_cruzo = False
    fecha_cruce_ms = None
    if superado:
        dias_desde_ultimo = 0
        dias = 0
        fecha_cruce_ms = t["ultimo"]["ms"]
    elif sube:
        exacto = (u - float(t["ultimo"]["val"])) / t["pendiente"]
        dias_desde_ultimo = max(1, js_round(exacto))
        fecha_cruce_ms = t["ultimo"]["ms"] + exacto * DIA
        restante = exacto - antig
        if restante <= 0:
            dias = 0
            ya_cruzo = True
        else:
            dias = max(1, js_round(restante))
    return {
        "n": t["n"],
        "ultimo": t["ultimo"],
        "pendiente": t["pendiente"],
        "r2": t["r2"],
        "antiguedad": js_round(antig),
        "umbral": u,
        "superado": superado,
        "sube": sube,
        "estable": (not superado) and (not sube),
        "tendenciaFirme": t["n"] >= 3 and t["r2"] >= 0.5,
        "diasDesdeUltimo": dias_desde_ultimo,
        "dias": dias,
        "yaCruzo": ya_cruzo,
        "fechaCruceMs": fecha_cruce_ms,
    }


def _finito(v: Any) -> bool:
    try:
        return v is not None and not isinstance(v, bool) and math.isfinite(float(v))
    except (TypeError, ValueError):
        return False


def parse_num(v: Any) -> float | None:
    """Igual que parseNum de centro-operaciones.js."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else None
    s = str(v).strip()
    if not s or re.match(r"^(\?|-|sinreg|no\s*se|sin\s*insumos|n/a|s/m)", s, re.I):
        return None
    c = re.sub(r"\*+$", "", s)
    c = re.sub(r"\s*(mm/s|°c|ppm|cst)\s*$", "", c, flags=re.I).strip()
    if re.match(r"^\d{1,3}(,\d{3})+(\.\d+)?$", c):
        c = c.replace(",", "")
    elif re.match(r"^\d+,\d+$", c):
        c = c.replace(",", ".")
    try:
        n = float(c)
    except ValueError:
        return None
    return n if math.isfinite(n) else None


def normalizar_fecha_iso(raw: Any) -> str:
    """Igual que normalizeFechaIso de centro-operaciones.js (sin el último
    recurso `new Date(s)`; esos formatos libres se descartan)."""
    s = str(raw if raw is not None else "").strip()
    if not s:
        return ""
    if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return s
    if re.match(r"^\d{4}-\d{2}-\d{2}T", s):
        return s[:10]
    if re.match(r"^\d{5}$", s):
        d = datetime.datetime(1970, 1, 1) + datetime.timedelta(days=int(s) - 25569)
        return d.strftime("%Y-%m-%d")
    m = re.match(r"^(\d{2})[-/](\d{2})[-/](\d{2,4})$", s)
    if m:
        y = f"20{m.group(3)}" if len(m.group(3)) == 2 else m.group(3)
        return f"{y}-{m.group(2)}-{m.group(1)}"
    return ""


def fecha_a_ms(iso: str) -> float | None:
    try:
        d = datetime.datetime.strptime(iso, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
    except ValueError:
        return None
    return d.timestamp() * 1000.0


def construir_series_vibracion(registros: list[dict[str, Any]]) -> dict[str, Any]:
    """Una serie mm/s por punto + eje (misma etiqueta que el Centro 360°) y el
    máximo global del equipo por fecha (`VIB::__GLOBAL_MAX__`), ordenadas por fecha."""
    orden = []
    for r in registros or []:
        if not isinstance(r, dict):
            continue
        iso = normalizar_fecha_iso(r.get("fecha"))
        ms = fecha_a_ms(iso) if iso else None
        if ms is not None:
            orden.append((iso, ms, r))
    orden.sort(key=lambda x: x[0])
    puntos: dict[str, list[dict[str, float]]] = {}
    global_por_fecha: dict[str, tuple[float, float]] = {}

    def agregar(label: str, iso: str, ms: float, val: float) -> None:
        puntos.setdefault(label, []).append({"ms": ms, "val": val, "fecha": iso})
        prev = global_por_fecha.get(iso)
        if prev is None or val > prev[1]:
            global_por_fecha[iso] = (ms, val)

    for iso, ms, rec in orden:
        if isinstance(rec.get("sections"), list):
            for sec in rec["sections"]:
                if not isinstance(sec, dict):
                    continue
                cols = [c for c in (sec.get("columns") or []) if isinstance(c, dict)]
                text_cols = [c for c in cols if c.get("type") == "text"]
                vib_cols = [c for c in cols if c.get("type") == "vib"]
                for r_idx, row in enumerate(sec.get("rows") or []):
                    if not isinstance(row, dict):
                        continue
                    nombre = " ".join(x for x in (str(row.get(c.get("key")) or "").strip() for c in text_cols) if x) or f"Fila {r_idx + 1}"
                    for col in vib_cols:
                        val = parse_num(row.get(col.get("key")))
                        if val is None:
                            continue
                        grupo = f" {col.get('group')}" if col.get("group") else ""
                        agregar(f"[VIB] {nombre}{grupo} ({col.get('label') or 'mm/s'})", iso, ms, val)
        elif isinstance(rec.get("pulleys"), list):
            for idx, pl in enumerate(rec["pulleys"]):
                if not isinstance(pl, dict):
                    continue
                nombre = str(pl.get("elemento") or pl.get("nombre") or f"Polea {idx + 1}").strip()
                for k, lado in (("laVib", "L/A"), ("lbVib", "L/B")):
                    val = parse_num(pl.get(k))
                    if val is not None:
                        agregar(f"[VIB] {nombre} {lado} (mm/s)", iso, ms, val)
        else:
            for pt in rec.get("points") or []:
                if not isinstance(pt, dict):
                    continue
                val = parse_num(pt.get("vib"))
                if val is not None:
                    agregar(f"[VIB] {pt.get('componente')} {pt.get('punto')} (mm/s)", iso, ms, val)

    global_pts = [{"ms": ms, "val": val, "fecha": iso} for iso, (ms, val) in sorted(global_por_fecha.items())]
    return {"global": global_pts, "puntos": puntos}


def normalizar_codigo_mh(raw: Any) -> str:
    clean = re.sub(r"\s+", "", str(raw if raw is not None else "")).upper()
    return clean if re.match(r"^MH\d{3,6}[A-Z]?$", clean) else ""


def _main() -> None:
    modo = sys.argv[1] if len(sys.argv) > 1 else "rul"
    data = json.loads(sys.stdin.read() or "{}")
    if modo == "rul":
        out = calcular_rul(data.get("pts") or [], data.get("umbral"), float(data.get("ahora")))
    elif modo == "limites":
        out = resolver_limites_vibracion_equipo(data)
    elif modo == "series":
        out = construir_series_vibracion(data.get("registros") or [])
    else:
        raise SystemExit(f"modo desconocido: {modo}")
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    _main()
