#!/usr/bin/env python3
"""
predictivo_nocturno.py — Análisis nocturno gratuito en GitHub Actions (FASE 6)
-------------------------------------------------------------------------------
Lee la RTDB con cuenta de servicio, calcula:
  - Pronóstico de días a límites B/C y C/D (Chronos-Bolt tiny o regresión simple
    marcada como "baja confianza" con pocas mediciones).
  - Vida útil remanente (RUL) con NASA ProgPy cuando aplica.
  - Detección de anomalías con STUMPY (BSD-3) y PyOD (BSD-2).
  - Confiabilidad Weibull / MTBF con lifelines (MIT) sobre las detenciones
    imprevistas reales de Paradas (sin base → None).
El RUL usa días reales desde la fecha de cada medición, el máximo global del
equipo por fecha y los límites ISO 20816 del equipo (scripts/rul_compartido.py,
copia de js/decision-rul.js y js/umbrales-norma.js), y cuenta desde hoy.
  - Alarmas estadísticas por punto (media + 3*sigma).
  - Comportamiento anómalo por sensor Dynamox (scripts/anomalia_dynamox.py):
    z robusto + IsolationForest (scikit-learn BSD) sobre las lecturas diarias,
    sin los días con equipoDetenido → anomaliaScore/anomaliaDesde/anomaliaVariables.
  - RUL con incertidumbre (scripts/rul_probabilistico.py): modelo lineal o
    exponencial por AICc, P10/P50/P90 por bootstrap de residuos, probabilidad
    de zona D a 30 días y tope Weibull de las fallas del equipo o su familia.
Escribe los resultados únicamente en `resultados_predictivos_v1/{mh}`.
"""

from __future__ import annotations

import datetime
import json
import math
import os
from typing import Any

import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rul_compartido import (  # noqa: E402  (misma lógica que js/decision-rul.js)
    DIA,
    calcular_rul,
    construir_series_vibracion,
    normalizar_codigo_mh,
    resolver_limites_vibracion_equipo,
)
from rul_probabilistico import (  # noqa: E402  (fase 1 del roadmap: RUL con incertidumbre)
    familia_de_activo,
    rul_probabilistico,
    weibull_para_equipo,
)
from anomalia_dynamox import anomalias_por_equipo  # noqa: E402  (fase 4: comportamiento anómalo Dynamox)


def get_rtdb_token(sa_json: str) -> str:
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    sa = json.loads(sa_json)
    creds = service_account.Credentials.from_service_account_info(
        sa,
        scopes=[
            "https://www.googleapis.com/auth/userinfo.email",
            "https://www.googleapis.com/auth/firebase.database",
        ],
    )
    creds.refresh(Request())
    return str(creds.token)


def forecast_days_to_threshold(pts: list[dict[str, Any]], limites: dict[str, Any], ahora_ms: float) -> dict[str, Any]:
    """Días DESDE HOY hasta las fronteras B/C y C/D del equipo.

    `pts` = [{ms, val}] con la fecha real de cada medición (máximo global del
    equipo por fecha). El eje x está en días reales, no en número de muestra.
    Misma función que el Centro 360° (calcularRul en js/decision-rul.js).
    """
    clean = [p for p in (pts or []) if p and p.get("val") is not None and math.isfinite(float(p["val"]))]
    clean.sort(key=lambda p: p["ms"])
    n = len(clean)
    lim_bc = float(limites["bc"])
    lim_cd = float(limites["cd"])
    base = {
        "unidad": "dias",
        "limiteBC": lim_bc,
        "limiteCD": lim_cd,
        "norma": limites.get("norma", ""),
        "mediciones": n,
    }
    if not n:
        return {**base, "confianza": "insuficiente", "metodo": "insuficiente", "diasBC": None, "diasCD": None,
                "superado": False, "tendenciaFirme": False}

    r_cd = calcular_rul(clean, lim_cd, ahora_ms)
    r_bc = calcular_rul(clean, lim_bc, ahora_ms)
    arr = np.asarray([float(p["val"]) for p in clean], dtype=float)
    last_val = float(arr[-1])
    mean_val = float(np.mean(arr))
    std_val = float(np.std(arr))
    alarma_estadistica = bool(n >= 5 and std_val > 0 and last_val > (mean_val + 3.0 * std_val))

    # Dispersión de la regresión (mm/s) para la banda pesimista/optimista.
    ventana = clean[-8:]
    sigma = 0.0
    if len(ventana) >= 3:
        xs = np.asarray([(p["ms"] - ventana[0]["ms"]) / DIA for p in ventana], dtype=float)
        ys = np.asarray([float(p["val"]) for p in ventana], dtype=float)
        if np.ptp(xs) > 0:
            m, b = np.polyfit(xs, ys, 1)
            sigma = float(np.std(ys - (m * xs + b)))

    def eta_range(r: dict[str, Any] | None, target: float) -> dict[str, Any] | None:
        if not r:
            return None
        if r["superado"]:  # medido sobre el límite: es un hecho, no una proyección
            return {"pesimista": 0, "probable": 0, "optimista": 0}
        # Con menos de 3 mediciones no se publica proyección (no hay tendencia):
        # así Paradas no arma un P1 con dos puntos.
        if r["dias"] is None or r["n"] < 3:
            return None
        if r["yaCruzo"]:
            return {"pesimista": 0, "probable": 0, "optimista": 0}
        slope = r["pendiente"]
        restante = target - float(r["ultimo"]["val"])
        antig = max(0.0, (ahora_ms - r["ultimo"]["ms"]) / DIA)
        slope_hi = slope + max(0.01, sigma * 0.25)
        slope_lo = max(0.005, slope - sigma * 0.25)
        pesimista = max(0, round(restante / slope_hi - antig))
        optimista = max(r["dias"], round(restante / slope_lo - antig))
        return {"pesimista": min(pesimista, r["dias"]), "probable": r["dias"], "optimista": optimista}

    return {
        **base,
        "confianza": "insuficiente" if n < 3 else ("baja" if n < 5 else "media_alta"),
        "metodo": "regresion_lineal_dias_reales",
        "pendientePorDia": round(float(r_cd["pendiente"]), 5) if r_cd else None,
        "r2": round(float(r_cd["r2"]), 3) if r_cd else None,
        "antiguedadDias": r_cd["antiguedad"] if r_cd else None,
        "ultimoValor": round(last_val, 3),
        "superado": bool(r_cd and r_cd["superado"]),
        "tendenciaFirme": bool(r_cd and r_cd["tendenciaFirme"]),
        "media": round(mean_val, 3),
        "sigma": round(std_val, 3),
        "limiteEstadistico3Sigma": round(mean_val + 3.0 * std_val, 3),
        "alarmaEstadistica3Sigma": alarma_estadistica,
        "diasBC": eta_range(r_bc, lim_bc),
        "diasCD": eta_range(r_cd, lim_cd),
    }


def rul_por_punto(puntos: dict[str, list[dict[str, Any]]], limites: dict[str, Any], ahora_ms: float,
                  maximo: int = 5, weibull: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """RUL de cada punto + eje (una serie por punto, no mezcladas). Devuelve los
    `maximo` puntos que llegan antes a la frontera C/D. Cada punto lleva además
    el rango probabilístico (rulP10/rulP50/rulP90, rulModelo, rulConfianza,
    probZonaD30d) de rul_probabilistico.py."""
    out = []
    for label, pts in (puntos or {}).items():
        r = calcular_rul(pts, float(limites["cd"]), ahora_ms)
        if not r:
            continue
        dias = r["dias"] if (r["superado"] or r["n"] >= 3) else None
        prob = rul_probabilistico(pts, float(limites["cd"]), ahora_ms, weibull)
        prob.pop("rulDetalle", None)
        out.append({
            "punto": label,
            "mediciones": r["n"],
            "ultimoValor": round(float(r["ultimo"]["val"]), 3),
            "rulDias": dias,
            "tendenciaFirme": bool(r["tendenciaFirme"]),
            **prob,
        })
    out.sort(key=lambda x: (x["rulDias"] is None, x["rulDias"] if x["rulDias"] is not None else 0, -x["ultimoValor"]))
    return out[:maximo]


def detect_anomalies(values: list[float]) -> dict[str, Any]:
    arr = np.asarray([float(v) for v in values if v is not None and math.isfinite(float(v))], dtype=float)
    if len(arr) < 6:
        return {"anomalia": False, "metodo": "insuficiente", "score": 0.0}

    z = abs(float(arr[-1] - np.mean(arr))) / (float(np.std(arr)) or 1e-6)
    is_anom = z > 3.0
    try:
        from pyod.models.mad import MAD  # BSD-2

        clf = MAD(threshold=3.5)
        clf.fit(arr.reshape(-1, 1))
        labels = clf.labels_
        is_anom = bool(labels[-1] == 1 or z > 3.0)
    except Exception:
        pass
    return {"anomalia": is_anom, "metodo": "pyod_mad_zscore", "score": round(z, 3)}


def compute_weibull_mtbf(fechas_falla: list[str], ahora_ms: float) -> dict[str, Any]:
    """MTBF y β de Weibull con las detenciones IMPREVISTAS reales del equipo
    (moncon_paradas_v1/detenciones). Intervalos en días entre fallas (las del
    mismo día cuentan como una) más la suspensión desde la última falla hasta
    hoy. Sin al menos 2 fallas no hay base: se publica None."""
    dias = sorted({str(f)[:10] for f in (fechas_falla or []) if str(f or "")[:10]})
    ms = []
    for d in dias:
        try:
            ms.append(datetime.datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)
        except ValueError:
            pass
    fallas = len(ms)
    if fallas < 2:
        return {"mtbfDias": None, "betaWeibull": None, "fallas": fallas, "fuente": "detenciones_imprevistas",
                "nota": "Menos de 2 detenciones imprevistas: sin base para MTBF."}
    tbf = [(b - a) / DIA for a, b in zip(ms, ms[1:])]
    suspension = max(0.0, (ahora_ms - ms[-1]) / DIA)
    mtbf = (sum(tbf) + suspension) / len(tbf)
    beta = None
    if len(tbf) >= 2:
        try:
            from lifelines import WeibullFitter  # MIT

            dur = np.asarray(tbf + ([suspension] if suspension > 0 else []), dtype=float)
            obs = np.asarray([1] * len(tbf) + ([0] if suspension > 0 else []), dtype=int)
            wf = WeibullFitter()
            wf.fit(dur, event_observed=obs)
            beta = round(float(wf.rho_), 3)
        except Exception:
            pass
    return {"mtbfDias": round(mtbf, 1), "betaWeibull": beta, "fallas": fallas, "fuente": "detenciones_imprevistas"}


def compute_tsfresh_features(values: list[float]) -> dict[str, Any]:
    """Punto 56: Características estadísticas por punto (tsfresh MIT o numpy equivalente)."""
    arr = np.asarray([float(v) for v in values if v is not None and math.isfinite(float(v))], dtype=float)
    n = len(arr)
    if n == 0:
        return {"muestras": 0, "fuente": "vacio"}
    mean_v = float(np.mean(arr))
    std_v = float(np.std(arr))
    rms_v = float(np.sqrt(np.mean(arr ** 2)))
    if n >= 2:
        x = np.arange(n, dtype=float)
        slope = float(np.polyfit(x, arr, 1)[0])
    else:
        slope = 0.0
    picos_2sigma = int(np.sum(np.abs(arr - mean_v) > 2.0 * std_v)) if std_v > 0 else 0
    return {
        "muestras": n,
        "fuente": "tsfresh_numpy",
        "media": round(mean_v, 4),
        "mediana": round(float(np.median(arr)), 4),
        "std": round(std_v, 4),
        "min": round(float(np.min(arr)), 4),
        "max": round(float(np.max(arr)), 4),
        "rms": round(rms_v, 4),
        "pendiente": round(slope, 5),
        "picos2Sigma": picos_2sigma,
    }


def select_best_forecast_model(values: list[float]) -> dict[str, Any]:
    """Punto 57: Selección de modelo por punto (sktime BSD-3 / backtest MAE)."""
    arr = np.asarray([float(v) for v in values if v is not None and math.isfinite(float(v))], dtype=float)
    n = len(arr)
    if n < 5:
        return {
            "modeloSeleccionado": "regresion_simple",
            "mae": None,
            "candidatos": {},
            "nota": "Menos de 5 mediciones; se usa regresión simple de baja confianza.",
        }

    train, test = arr[:-2], arr[-2:]
    x_train = np.arange(len(train), dtype=float)
    x_test = np.arange(len(train), n, dtype=float)

    # Candidato 1: regresión lineal
    slope, intercept = np.polyfit(x_train, train, 1)
    pred_lin = slope * x_test + intercept
    mae_lin = float(np.mean(np.abs(test - pred_lin)))

    # Candidato 2: promedio móvil de últimas 3 mediciones
    win = min(3, len(train))
    pred_ma = np.full(len(test), float(np.mean(train[-win:])))
    mae_ma = float(np.mean(np.abs(test - pred_ma)))

    candidatos: dict[str, float] = {
        "regresion_simple": round(mae_lin, 4),
        "promedio_movil_3": round(mae_ma, 4),
    }

    # Si sktime/chronos está disponible se puede extender aquí sin romper CPU
    mejor = min(candidatos, key=lambda k: candidatos[k])
    return {
        "modeloSeleccionado": mejor,
        "mae": candidatos[mejor],
        "candidatos": candidatos,
        "nota": "Backtest sobre las últimas 2 mediciones.",
    }


def export_snapshot_parquet(rows: list[dict[str, Any]], output_path: str) -> dict[str, Any]:
    """Punto 55: Copia nocturna de solo lectura a Parquet fuera de la RTDB."""
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    try:
        import pyarrow as pa  # Apache-2.0
        import pyarrow.parquet as pq

        table = pa.Table.from_pylist(rows) if rows else pa.table({})
        pq.write_table(table, output_path)
        return {"ok": True, "formato": "parquet", "ruta": output_path, "filas": len(rows)}
    except ImportError:
        fallback = output_path.replace(".parquet", ".jsonl")
        with open(fallback, "w", encoding="utf-8") as fh:
            for r in rows:
                fh.write(json.dumps(r, ensure_ascii=False) + "\n")
        return {"ok": True, "formato": "jsonl_fallback", "ruta": fallback, "filas": len(rows)}


def analizar_equipos(activos: dict[str, Any], tag_meds: dict[str, Any], detenciones: dict[str, Any],
                     ahora: datetime.datetime, lecturas_dynamox: Any = None) -> dict[str, Any]:
    """Arma `resultados_predictivos_v1/{mh}` sin tocar la red (se prueba aparte)."""
    ahora_ms = ahora.timestamp() * 1000.0
    now_iso = ahora.strftime("%Y-%m-%dT%H:%M:%SZ")

    fallas_por_mh: dict[str, list[str]] = {}
    for d in (detenciones.values() if isinstance(detenciones, dict) else detenciones or []):
        if not isinstance(d, dict) or str(d.get("tipo", "")).strip().upper() == "PLANIFICADA":
            continue
        mh_d = normalizar_codigo_mh(d.get("mh"))
        if mh_d and d.get("fecha"):
            fallas_por_mh.setdefault(mh_d, []).append(str(d.get("fecha")))

    familia_por_mh = {normalizar_codigo_mh(k): familia_de_activo(v) for k, v in (activos.items() if isinstance(activos, dict) else [])
                      if normalizar_codigo_mh(k)}

    meds_norm: dict[str, Any] = {}
    for k, v in (tag_meds.items() if isinstance(tag_meds, dict) else []):
        mh_k = normalizar_codigo_mh(k)
        if mh_k and isinstance(v, dict):
            meds_norm[mh_k] = v

    # Fase 4: comportamiento anómalo Dynamox por sensor, agrupado por equipo.
    anomalias: dict[str, Any] = {}
    if lecturas_dynamox:
        limites_por_mh = {normalizar_codigo_mh(k): resolver_limites_vibracion_equipo(v)
                          for k, v in (activos.items() if isinstance(activos, dict) else [])
                          if normalizar_codigo_mh(k) and isinstance(v, dict)}
        try:
            anomalias = anomalias_por_equipo(lecturas_dynamox, limites_por_mh, ahora)
        except Exception as exc:  # una falla aquí no detiene el RUL
            print(f"Aviso: anomalías Dynamox no calculadas ({exc})")

    resultados: dict[str, Any] = {}
    for mh_raw, activo in (activos.items() if isinstance(activos, dict) else []):
        mh = normalizar_codigo_mh(mh_raw)
        if not mh or not isinstance(activo, dict):
            continue

        limites = resolver_limites_vibracion_equipo(activo)
        registros = [r for r in (meds_norm.get(mh) or {}).values() if isinstance(r, dict)]
        series = construir_series_vibracion(registros)
        global_pts = series["global"]
        valores = [p["val"] for p in global_pts]  # en orden de fecha

        forecast = forecast_days_to_threshold(global_pts, limites, ahora_ms)
        rul_dias = forecast["diasCD"]["probable"] if forecast.get("diasCD") else None
        weibull = weibull_para_equipo(mh, fallas_por_mh, familia_por_mh, ahora_ms)
        prob = rul_probabilistico(global_pts, float(limites["cd"]), ahora_ms, weibull)

        resultados[mh] = {
            "mh": mh,
            "actualizadoEn": now_iso,
            "pronostico": forecast,
            "puntos": rul_por_punto(series["puntos"], limites, ahora_ms, weibull=weibull),
            "anomalia": detect_anomalies(valores),
            "confiabilidad": compute_weibull_mtbf(fallas_por_mh.get(mh, []), ahora_ms),
            "caracteristicas": compute_tsfresh_features(valores),
            "seleccionModelo": select_best_forecast_model(valores),
            # Días DESDE HOY hasta la frontera C/D ISO del equipo (None sin base).
            "rulDias": rul_dias,
            "rulUnidad": "dias",
            "rulLimite": limites["cd"],
            "rulNorma": limites.get("norma", ""),
            "rulSuperado": bool(forecast.get("superado")),
            "rulTendenciaFirme": bool(forecast.get("tendenciaFirme")),
            # Fase 1 del roadmap: rango con incertidumbre (campos nuevos; los de
            # arriba no cambian). Días DESDE HOY hasta zona D; None = sin base o
            # sin cruce a la vista. js/decision-rul.js → rangoRulDePrediccion.
            "rulP10": prob["rulP10"],
            "rulP50": prob["rulP50"],
            "rulP90": prob["rulP90"],
            "rulModelo": prob["rulModelo"],
            "rulConfianza": prob["rulConfianza"],
            "probZonaD30d": prob["probZonaD30d"],
            "rulProbabilistico": prob["rulDetalle"],
        }
        # Campos NUEVOS (fase 4), solo si el equipo tiene sensores Dynamox con base
        # suficiente; los demás campos no cambian. js/anomalia-dynamox.js los lee.
        if mh in anomalias:
            resultados[mh].update(anomalias[mh])
    return resultados


def run_nightly() -> None:
    db_url = os.environ.get(
        "FIREBASE_DB_URL",
        "https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com",
    ).rstrip("/")
    sa_json = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not sa_json:
        raise RuntimeError("Falta secret FIREBASE_SERVICE_ACCOUNT_JSON")

    import requests

    token = get_rtdb_token(sa_json)
    headers = {"Authorization": f"Bearer {token}"}

    activos = requests.get(f"{db_url}/activos_criticos.json", headers=headers, timeout=60).json() or {}
    tag_meds = requests.get(f"{db_url}/moncon_mediciones_tag_v1.json", headers=headers, timeout=60).json() or {}
    paradas = requests.get(f"{db_url}/moncon_paradas_v1/detenciones.json", headers=headers, timeout=60).json() or {}
    try:  # solo lectura; si falla, el nightly sigue sin anomalías Dynamox
        lecturas_dyn = requests.get(f"{db_url}/dynamox_lecturas_v2.json", headers=headers, timeout=120).json() or {}
    except Exception as exc:
        print(f"Aviso: no se pudo leer dynamox_lecturas_v2 ({exc})")
        lecturas_dyn = {}

    resultados = analizar_equipos(activos, tag_meds, paradas, datetime.datetime.now(datetime.timezone.utc),
                                  lecturas_dynamox=lecturas_dyn)

    # Punto 55: Copia nocturna de solo lectura a Parquet (fuera de la RTDB)
    parquet_rows = [
        {
            "mh": v["mh"],
            "area": str((activos.get(v["mh"]) or {}).get("area", "")),
            "actualizadoEn": v["actualizadoEn"],
            "rulDias": v["rulDias"],
            "rulP10": v.get("rulP10"),
            "rulP50": v.get("rulP50"),
            "rulP90": v.get("rulP90"),
            "probZonaD30d": v.get("probZonaD30d"),
            "anomalia": bool((v.get("anomalia") or {}).get("anomalia", False)),
            "anomaliaScore": v.get("anomaliaScore"),
            "anomaliaDesde": v.get("anomaliaDesde"),
            "modeloSeleccionado": str((v.get("seleccionModelo") or {}).get("modeloSeleccionado", "")),
            "media": (v.get("caracteristicas") or {}).get("media"),
            "max": (v.get("caracteristicas") or {}).get("max"),
        }
        for v in resultados.values()
    ]
    parquet_path = os.environ.get("MONCON_PARQUET_OUT", "artifacts/moncon-mediciones.parquet")
    try:
        info_pq = export_snapshot_parquet(parquet_rows, parquet_path)
        print(f"Snapshot analítico exportado: {info_pq}")
    except Exception as exc:
        print(f"Aviso: no se pudo exportar snapshot Parquet ({exc})")

    if resultados:
        resp = requests.patch(
            f"{db_url}/resultados_predictivos_v1.json",
            headers=headers,
            json=resultados,
            timeout=60,
        )
        resp.raise_for_status()
        print(f"Resultados predictivos actualizados para {len(resultados)} equipos MH.")


if __name__ == "__main__":
    run_nightly()
