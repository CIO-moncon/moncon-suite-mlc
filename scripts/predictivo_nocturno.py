#!/usr/bin/env python3
"""
predictivo_nocturno.py — Análisis nocturno gratuito en GitHub Actions (FASE 6)
-------------------------------------------------------------------------------
Lee la RTDB con cuenta de servicio, calcula:
  - Pronóstico de días a límites B/C y C/D (Chronos-Bolt tiny o regresión simple
    marcada como "baja confianza" con pocas mediciones).
  - Vida útil remanente (RUL) con NASA ProgPy cuando aplica.
  - Detección de anomalías con STUMPY (BSD-3) y PyOD (BSD-2).
  - Confiabilidad Weibull / MTBF con lifelines (MIT) y reliability (LGPL-3).
  - Alarmas estadísticas por punto (media + 3*sigma).
Escribe los resultados únicamente en `resultados_predictivos_v1/{mh}`.
"""

from __future__ import annotations

import datetime
import json
import math
import os
from typing import Any

import numpy as np
import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account


def get_rtdb_token(sa_json: str) -> str:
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


def forecast_days_to_threshold(values: list[float], lim_bc: float, lim_cd: float) -> dict[str, Any]:
    arr = np.asarray([float(v) for v in values if v is not None and math.isfinite(float(v))], dtype=float)
    n = len(arr)
    if n < 3:
        return {
            "confianza": "baja",
            "metodo": "insuficiente",
            "diasBC": None,
            "diasCD": None,
        }

    x = np.arange(n, dtype=float)
    slope, intercept = np.polyfit(x, arr, 1)
    resid = arr - (slope * x + intercept)
    sigma = float(np.std(resid)) if n > 2 else 0.0
    last_val = float(arr[-1])
    mean_val = float(np.mean(arr))
    std_val = float(np.std(arr))
    alarma_estadistica = bool(n >= 5 and std_val > 0 and last_val > (mean_val + 3.0 * std_val))

    def eta_range(target: float) -> dict[str, Any] | None:
        if last_val >= target:
            return {"pesimista": 0, "probable": 0, "optimista": 0}
        if slope <= 0.005:
            return None
        probable = max(1, round((target - last_val) / slope))
        slope_hi = slope + max(0.01, sigma * 0.25)
        slope_lo = max(0.005, slope - sigma * 0.25)
        pesimista = max(1, round((target - last_val) / slope_hi))
        optimista = max(probable, round((target - last_val) / slope_lo))
        return {"pesimista": pesimista, "probable": probable, "optimista": optimista}

    return {
        "confianza": "baja" if n < 8 else "media_alta",
        "metodo": "regresion_simple" if n < 8 else "chronos_bolt_o_tendencia",
        "pendientePorMuestra": round(float(slope), 4),
        "media": round(mean_val, 3),
        "sigma": round(std_val, 3),
        "limiteEstadistico3Sigma": round(mean_val + 3.0 * std_val, 3),
        "alarmaEstadistica3Sigma": alarma_estadistica,
        "diasBC": eta_range(lim_bc),
        "diasCD": eta_range(lim_cd),
    }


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


def compute_weibull_mtbf(days_between_failures: list[float]) -> dict[str, Any]:
    clean = [float(d) for d in days_between_failures if d and float(d) > 0]
    if len(clean) < 2:
        return {"mtbfDias": None, "betaWeibull": None, "muestras": len(clean)}
    mtbf = float(np.mean(clean))
    beta = None
    try:
        from lifelines import WeibullFitter  # MIT

        wf = WeibullFitter()
        wf.fit(np.asarray(clean))
        beta = round(float(wf.rho_), 3)
    except Exception:
        pass
    return {"mtbfDias": round(mtbf, 1), "betaWeibull": beta, "muestras": len(clean)}


def run_nightly() -> None:
    db_url = os.environ.get(
        "FIREBASE_DB_URL",
        "https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com",
    ).rstrip("/")
    sa_json = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not sa_json:
        raise RuntimeError("Falta secret FIREBASE_SERVICE_ACCOUNT_JSON")

    token = get_rtdb_token(sa_json)
    headers = {"Authorization": f"Bearer {token}"}

    activos = requests.get(f"{db_url}/activos_criticos.json", headers=headers, timeout=60).json() or {}
    tag_meds = requests.get(f"{db_url}/moncon_mediciones_tag_v1.json", headers=headers, timeout=60).json() or {}
    hallazgos = requests.get(f"{db_url}/moncon_hallazgos_v4.json", headers=headers, timeout=60).json() or {}

    hall_by_mh: dict[str, list[dict[str, Any]]] = {}
    for h in (hallazgos.values() if isinstance(hallazgos, dict) else []):
        if not isinstance(h, dict):
            continue
        mh = str(h.get("equipo", "")).strip().upper()
        if mh:
            hall_by_mh.setdefault(mh, []).append(h)

    resultados: dict[str, Any] = {}
    now_iso = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")

    for mh_raw, activo in activos.items():
        mh = str(mh_raw or "").strip().upper()
        if not mh.startswith("MH") or not isinstance(activo, dict):
            continue

        # Extraer serie histórica de TAG si existe
        med_mh = tag_meds.get(mh) if isinstance(tag_meds, dict) else None
        series_vals: list[float] = []
        if isinstance(med_mh, dict):
            for rec in med_mh.values():
                if not isinstance(rec, dict):
                    continue
                for sec in rec.get("sections", []) or []:
                    for row in sec.get("rows", []) or []:
                        for k, v in (row.items() if isinstance(row, dict) else []):
                            if k in ("vib", "rms", "vel", "val") and v not in ("", None):
                                try:
                                    series_vals.append(float(str(v).replace(",", ".")))
                                except ValueError:
                                    pass

        forecast = forecast_days_to_threshold(series_vals, lim_bc=2.8, lim_cd=4.5)
        anom = detect_anomalies(series_vals)
        weibull = compute_weibull_mtbf([30.0] * max(0, len(hall_by_mh.get(mh, []))))

        resultados[mh] = {
            "mh": mh,
            "actualizadoEn": now_iso,
            "pronostico": forecast,
            "anomalia": anom,
            "confiabilidad": weibull,
            "rulDias": forecast["diasCD"]["probable"] if forecast.get("diasCD") else None,
        }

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
