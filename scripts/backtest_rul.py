#!/usr/bin/env python3
"""
backtest_rul.py — ¿Acierta el RUL probabilístico? (roadmap fase 1)
-------------------------------------------------------------------
Toma los historiales de vibración que terminaron en una falla o intervención
conocida y repite el cálculo nocturno "como si fuera" cada fecha de medición
anterior al evento, usando solo lo que se sabía ese día (mediciones y fallas
previas; sin mirar el futuro):

  eventos = detenciones imprevistas de Paradas (moncon_paradas_v1/detenciones)
          + hallazgos cerrados con intervención (moncon_hallazgos_v4, estado
            resuelto/cerrado/mitigado/atendido/ejecutado/normalizado, con
            fechaResuelto; los DESCARTADO y falsa_alarma no cuentan).

Para cada corte mide:
  - cobertura del intervalo P10–P90 (lo ideal es ~80 %),
  - error del P50 contra los días que realmente faltaban (MAE, mediana, sesgo),
  - cuántas veces no proyectó cruce (sin alza) aunque el evento llegó.
Los cortes con la última medición ya sobre C/D se cuentan aparte (no son
proyección).

Uso:
  python scripts/backtest_rul.py --sintetico [--salida artifacts/backtest-rul]
  python scripts/backtest_rul.py --produccion [--salida ...]   # SOLO LECTURA

En producción lee con la cuenta de servicio (FIREBASE_SERVICE_ACCOUNT_JSON) y
hace únicamente GET: este archivo no tiene ninguna llamada de escritura (lo
verifica scripts/test_rul_probabilistico.py). Workflow manual:
.github/workflows/backtest-rul.yml (sube el informe como artefacto).
"""

from __future__ import annotations

import argparse
import datetime
import json
import math
import os
import sys
from typing import Any

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rul_compartido import (  # noqa: E402
    DIA,
    construir_series_vibracion,
    normalizar_codigo_mh,
    resolver_limites_vibracion_equipo,
)
from rul_probabilistico import (  # noqa: E402
    familia_de_activo,
    rul_probabilistico,
    weibull_para_equipo,
)

ESTADOS_RESUELTOS = {"RESUELTO", "CERRADO", "MITIGADO", "ATENDIDO", "EJECUTADO", "NORMALIZADO"}


def _estado(h: dict[str, Any]) -> str:
    import re
    import unicodedata

    raw = h.get("estado", h.get("status", h.get("condicion"))) or "ACTIVO"
    s = unicodedata.normalize("NFD", str(raw).strip().upper())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"^(RESUELT|CERRAD|MITIGAD|DESCARTAD|ATENDID|EJECUTAD|NORMALIZAD)A$", r"\1O", s)


def _ms(fecha: Any) -> float | None:
    s = str(fecha or "")[:10]
    try:
        return datetime.datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc).timestamp() * 1000.0
    except ValueError:
        return None


def _valores(x: Any) -> list[dict[str, Any]]:
    it = x.values() if isinstance(x, dict) else (x or [])
    return [v for v in it if isinstance(v, dict)]


def eventos_por_equipo(detenciones: Any, hallazgos: Any) -> dict[str, list[dict[str, Any]]]:
    """Fallas (Paradas imprevistas) e intervenciones (hallazgos resueltos), por MH y día."""
    out: dict[str, dict[float, str]] = {}
    for d in _valores(detenciones):
        if str(d.get("tipo", "")).strip().upper() == "PLANIFICADA":
            continue
        mh, ms = normalizar_codigo_mh(d.get("mh")), _ms(d.get("fecha"))
        if mh and ms is not None:
            out.setdefault(mh, {})[ms] = "falla"
    for h in _valores(hallazgos):
        if _estado(h) not in ESTADOS_RESUELTOS or h.get("resultadoIntervencion") == "falsa_alarma":
            continue
        mh, ms = normalizar_codigo_mh(h.get("equipo") or h.get("mh")), _ms(h.get("fechaResuelto"))
        if mh and ms is not None:
            out.setdefault(mh, {}).setdefault(ms, "intervencion")
    return {mh: [{"ms": ms, "tipo": t} for ms, t in sorted(ev.items())] for mh, ev in out.items()}


def backtest(activos: Any, tag_meds: Any, detenciones: Any, hallazgos: Any, muestras: int = 400) -> dict[str, Any]:
    activos = activos if isinstance(activos, dict) else {}
    eventos = eventos_por_equipo(detenciones, hallazgos)
    familia_por_mh = {normalizar_codigo_mh(k): familia_de_activo(v) for k, v in activos.items() if normalizar_codigo_mh(k)}
    fallas_fechas: dict[str, list[tuple[float, str]]] = {}
    for d in _valores(detenciones):
        if str(d.get("tipo", "")).strip().upper() == "PLANIFICADA":
            continue
        mh, ms = normalizar_codigo_mh(d.get("mh")), _ms(d.get("fecha"))
        if mh and ms is not None:
            fallas_fechas.setdefault(mh, []).append((ms, str(d.get("fecha"))[:10]))
    meds = {normalizar_codigo_mh(k): v for k, v in (tag_meds.items() if isinstance(tag_meds, dict) else []) if normalizar_codigo_mh(k)}

    filas: list[dict[str, Any]] = []
    for mh, evs in eventos.items():
        registros = _valores(meds.get(mh))
        if not registros:
            continue
        lim = resolver_limites_vibracion_equipo(activos.get(mh) or {})
        cd = float(lim["cd"])
        serie = construir_series_vibracion(registros)["global"]
        previo = -math.inf
        for ev in evs:
            # Ciclo de vida: mediciones después del evento anterior y antes de este.
            seg = [p for p in serie if previo < p["ms"] < ev["ms"]]
            previo = ev["ms"]
            for i in range(len(seg)):
                corte = seg[i]["ms"]
                hist = seg[: i + 1]
                if len(hist) < 3:
                    continue
                # Solo las fallas conocidas antes del corte (sin mirar el futuro).
                fallas_previas = {m: [f for (ms, f) in lst if ms < corte] for m, lst in fallas_fechas.items()}
                w = weibull_para_equipo(mh, fallas_previas, familia_por_mh, corte)
                r = rul_probabilistico(hist, cd, corte, w, muestras=muestras)
                real = (ev["ms"] - corte) / DIA
                filas.append({"mh": mh, "evento": ev["tipo"], "corte": corte, "realDias": round(real, 1),
                              "p10": r["rulP10"], "p50": r["rulP50"], "p90": r["rulP90"], "modelo": r["rulModelo"],
                              "confianza": r["rulConfianza"], "prob30": r["probZonaD30d"]})
    return resumir(filas)


def resumir(filas: list[dict[str, Any]]) -> dict[str, Any]:
    medidas = [f for f in filas if f["modelo"] == "medido"]
    proy = [f for f in filas if f["modelo"] not in (None, "medido")]
    con_p50 = [f for f in proy if f["p50"] is not None]
    sin_cruce = [f for f in proy if f["p50"] is None]

    def cubre(f: dict[str, Any]) -> bool:
        lo = f["p10"] if f["p10"] is not None else math.inf
        hi = f["p90"] if f["p90"] is not None else math.inf
        return lo <= f["realDias"] <= hi

    err = np.asarray([f["p50"] - f["realDias"] for f in con_p50], dtype=float)
    # Calibración de la probabilidad a 30 días (Brier).
    brier_f = [f for f in proy if f["prob30"] is not None]
    brier = float(np.mean([(f["prob30"] - (1.0 if f["realDias"] <= 30 else 0.0)) ** 2 for f in brier_f])) if brier_f else None

    def r(v: float | None, d: int = 1) -> float | None:
        return None if v is None or not math.isfinite(v) else round(v, d)

    por_conf = {}
    for c in ("alta", "media", "baja"):
        g = [f for f in con_p50 if f["confianza"] == c]
        por_conf[c] = {"cortes": len(g), "cobertura": r(sum(cubre(f) for f in g) / len(g), 3) if g else None,
                       "maeP50": r(float(np.mean([abs(f["p50"] - f["realDias"]) for f in g]))) if g else None}
    return {
        "cortes": len(filas),
        "equipos": len({f["mh"] for f in filas}),
        "cortesSobreLimite": len(medidas),
        "cortesProyectados": len(proy),
        "cortesConP50": len(con_p50),
        "cortesSinCruce": len(sin_cruce),
        "coberturaP10P90": r(sum(cubre(f) for f in con_p50) / len(con_p50), 3) if con_p50 else None,
        "coberturaObjetivo": 0.8,
        "maeP50Dias": r(float(np.mean(np.abs(err)))) if len(err) else None,
        "medianaErrorAbsP50Dias": r(float(np.median(np.abs(err)))) if len(err) else None,
        "sesgoP50Dias": r(float(np.mean(err))) if len(err) else None,
        "errorRelativoMedianoP50": r(float(np.median(np.abs(err) / np.maximum([f["realDias"] for f in con_p50], 1.0))), 3) if len(err) else None,
        "brierProb30d": r(brier, 3),
        "porConfianza": por_conf,
        "filas": filas,
    }


def informe_markdown(res: dict[str, Any], origen: str) -> str:
    def v(x: Any, suf: str = "") -> str:
        if x is None:
            return "s/d"
        if isinstance(x, float):
            return f"{x:.3f}".rstrip("0").rstrip(".").replace(".", ",") + suf
        return f"{x}{suf}"

    cob = res.get("coberturaP10P90")
    lineas = [
        f"# Backtest del RUL probabilístico ({origen})",
        "",
        f"- Equipos con evento e historial: {res['equipos']}; cortes evaluados: {res['cortes']}.",
        f"- Cortes ya sobre C/D (no son proyección): {res['cortesSobreLimite']}.",
        f"- Cortes con P50: {res['cortesConP50']}; sin cruce a la vista aunque el evento llegó: {res['cortesSinCruce']}.",
        f"- Cobertura P10–P90: {v(None if cob is None else round(cob * 100, 1), ' %')} (objetivo 80 %).",
        f"- Error del P50: MAE {v(res['maeP50Dias'], ' d')}, mediana {v(res['medianaErrorAbsP50Dias'], ' d')}, sesgo {v(res['sesgoP50Dias'], ' d')} (positivo = optimista).",
        f"- Error relativo mediano del P50: {v(None if res['errorRelativoMedianoP50'] is None else round(res['errorRelativoMedianoP50'] * 100, 1), ' %')}.",
        f"- Brier de la probabilidad a 30 días: {v(res['brierProb30d'])} (0 = perfecto, 0,25 = moneda al aire).",
        "",
        "| Confianza | Cortes | Cobertura | MAE P50 (d) |",
        "|---|---|---|---|",
    ]
    for c, g in res["porConfianza"].items():
        lineas.append(f"| {c} | {g['cortes']} | {v(None if g['cobertura'] is None else round(g['cobertura'] * 100, 1), ' %')} | {v(g['maeP50'])} |")
    lineas += ["", "Eventos = detenciones imprevistas de Paradas y hallazgos cerrados con intervención (fechaResuelto).",
               "Cada corte usa solo las mediciones y fallas conocidas ese día."]
    return "\n".join(lineas) + "\n"


# ---------------------------------------------------------------------------
# Datos sintéticos (para los tests y para probar el script sin producción)
# ---------------------------------------------------------------------------
def generar_sinteticos(semilla: int = 7, equipos: int = 12, ciclos: int = 3,
                       inicio: datetime.date = datetime.date(2023, 1, 2)) -> dict[str, Any]:
    """Equipos tipo bomba (grupo 2 rígido, C/D 4,5 mm/s) que se degradan lineal
    o exponencialmente, con ruido de medición ~6 %, medidos cada ~14 días. Cada
    ciclo termina en una falla (Paradas) o una intervención (hallazgo resuelto)
    pocos días después de cruzar C/D, y el equipo vuelve a su nivel base."""
    rng = np.random.default_rng(semilla)
    activos, meds, dets, halls = {}, {}, {}, {}
    for e in range(equipos):
        mh = f"MH{9100 + e}"
        activos[mh] = {"descripcion": "Bomba de pulpa"}
        meds[mh] = {}
        dia = 0
        for c in range(ciclos):
            y0 = float(rng.uniform(1.0, 2.0))
            vida = float(rng.uniform(90, 240))  # días hasta C/D
            exp = bool(rng.random() < 0.5)
            t = 0.0
            while True:
                if exp:
                    k = math.log(4.5 / y0) / vida
                    y = y0 * math.exp(k * t)
                else:
                    y = y0 + (4.5 - y0) * t / vida
                if y > 4.5:
                    break
                val = max(0.1, y * (1 + rng.normal(0, 0.06)))
                f = inicio + datetime.timedelta(days=int(dia + t))
                meds[mh][f"{mh}-{c}-{int(t)}"] = {"fecha": f.isoformat(), "points": [{"componente": "Motor", "punto": "LA", "vib": round(val, 2)}]}
                t += float(rng.integers(10, 19))
            fecha_ev = inicio + datetime.timedelta(days=int(dia + vida + rng.integers(0, 6)))
            if rng.random() < 0.6:
                dets[f"{mh}-d{c}"] = {"mh": mh, "fecha": fecha_ev.isoformat(), "tipo": "IMPREVISTA"}
            else:
                halls[f"{mh}-h{c}"] = {"equipo": mh, "estado": "RESUELTO", "fechaResuelto": fecha_ev.isoformat()}
            dia += vida + 10
    return {"activos": activos, "tag_meds": meds, "detenciones": dets, "hallazgos": halls}


# ---------------------------------------------------------------------------
# Producción (solo lectura)
# ---------------------------------------------------------------------------
def leer_produccion() -> dict[str, Any]:
    import requests

    from predictivo_nocturno import get_rtdb_token

    db_url = os.environ.get("FIREBASE_DB_URL", "https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com").rstrip("/")
    sa = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not sa:
        raise RuntimeError("Falta secret FIREBASE_SERVICE_ACCOUNT_JSON")
    headers = {"Authorization": f"Bearer {get_rtdb_token(sa)}"}

    def leer(ruta: str) -> Any:
        resp = requests.get(f"{db_url}/{ruta}.json", headers=headers, timeout=120)
        resp.raise_for_status()
        return resp.json() or {}

    return {
        "activos": leer("activos_criticos"),
        "tag_meds": leer("moncon_mediciones_tag_v1"),
        "detenciones": leer("moncon_paradas_v1/detenciones"),
        "hallazgos": leer("moncon_hallazgos_v4"),
    }


def main(argv: list[str] | None = None) -> dict[str, Any]:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--sintetico", action="store_true")
    g.add_argument("--produccion", action="store_true")
    ap.add_argument("--salida", default="artifacts/backtest-rul")
    ap.add_argument("--muestras", type=int, default=400)
    a = ap.parse_args(argv)
    datos = generar_sinteticos() if a.sintetico else leer_produccion()
    res = backtest(datos["activos"], datos["tag_meds"], datos["detenciones"], datos["hallazgos"], muestras=a.muestras)
    origen = "datos sintéticos" if a.sintetico else "producción, solo lectura"
    os.makedirs(a.salida, exist_ok=True)
    with open(os.path.join(a.salida, "backtest-rul.json"), "w", encoding="utf-8") as fh:
        json.dump(res, fh, ensure_ascii=False, indent=1)
    md = informe_markdown(res, origen)
    with open(os.path.join(a.salida, "backtest-rul.md"), "w", encoding="utf-8") as fh:
        fh.write(md)
    print(md)
    resumen = os.environ.get("GITHUB_STEP_SUMMARY")
    if resumen:
        with open(resumen, "a", encoding="utf-8") as fh:
            fh.write(md)
    return res


if __name__ == "__main__":
    main()
