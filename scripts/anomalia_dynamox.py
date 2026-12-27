#!/usr/bin/env python3
"""
anomalia_dynamox.py — Comportamiento anómalo de los sensores Dynamox (roadmap fase 4)
--------------------------------------------------------------------------------------
Por sensor arma un modelo de comportamiento NORMAL con sus propias lecturas
diarias (dynamox_lecturas_v2: rms de velocidad, temperatura y aceleración RMS)
y avisa cuando los últimos días se salen de ese comportamiento, aunque la
vibración siga bajo los límites ISO 20816 del equipo.

Modelo (elegido por tener menos falsos positivos con pocos datos):
  - Línea base = los días anteriores a la ventana reciente (hasta 60 días).
  - Z robusto por variable: (x - mediana) / (1,4826 · MAD), con un piso de
    dispersión (5 % de la mediana y un mínimo físico por variable) para que un
    sensor muy estable no dispare con ruido de décimas. Solo cuenta el ALZA
    (más vibración, más temperatura).
  - Día anómalo: alguna variable con z ≥ UMBRAL_Z.
  - Anomalía publicada: al menos PERSISTENCIA_MIN días anómalos seguidos que
    terminan en la última lectura (un pico de un día no basta).
  - Con ≥ 30 días de línea base, IsolationForest (scikit-learn, BSD-3) sobre
    las mismas variables confirma: si el bosque dice que el último día es
    normal, no se publica. Sin scikit-learn queda solo el z robusto.
  - Los días con el equipo detenido (`equipoDetenido: true`) no entran ni a
    la línea base ni a la ventana.

Comparado con datos sintéticos de comportamiento normal (30 a 90 días),
IsolationForest solo marca alrededor de un 2–5 % de días por construcción
(contaminación), mientras el z robusto con persistencia de 2 días no marcó
ninguno (scripts/test_anomalia_dynamox.py lo mide).

Sin red ni escritura: predictivo_nocturno.py lo llama y publica los campos
nuevos anomaliaScore, anomaliaDesde y anomaliaVariables (y anomaliaDetalle)
en resultados_predictivos_v1/{mh}. Lector en la suite: js/anomalia-dynamox.js.
"""

from __future__ import annotations

import datetime
import math
import re
from typing import Any

import numpy as np

UMBRAL_Z = 3.5
PERSISTENCIA_MIN = 2
VENTANA_RECIENTE = 7
BASE_MIN = 10
BASE_MAX = 60
BASE_BOSQUE = 30
PISO_RELATIVO = 0.05
# Variables publicadas → campos de la lectura y piso absoluto de dispersión.
VARIABLES = {
    "rms": {"campos": ("rms",), "piso": 0.05},             # mm/s
    "temperatura": {"campos": ("temperatura",), "piso": 0.5},  # °C
    "aceleracion": {"campos": ("aceleracionRms",), "piso": 0.02},  # g
}


def _num(v: Any) -> float | None:
    if v is None or v == "" or isinstance(v, bool):
        return None
    try:
        f = float(str(v).replace(",", ".")) if not isinstance(v, (int, float)) else float(v)
    except ValueError:
        return None
    return f if math.isfinite(f) else None


def _dia(l: dict[str, Any]) -> str:
    for k in ("fechaHoraDescarga", "fechaIso", "fecha", "lastCollection", "fechaLectura", "fechaUltimaDescarga"):
        s = str(l.get(k) or "").strip()
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
        if m:
            return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
        m = re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})", s)
        if m:
            return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    return ""


def _mh(raw: Any) -> str:
    clean = re.sub(r"[\s_]+", "", str(raw if raw is not None else "")).upper().replace("MH-", "MH")
    return clean if re.match(r"^MH\d{3,6}[A-Z]?$", clean) else ""


def series_por_sensor(lecturas: Any) -> dict[str, dict[str, Any]]:
    """dynamox_lecturas_v2 → {idSensor: {mh, punto, dias: {dia: {var: valor}}, detenidos: set}}.
    Un día con cualquier lectura `equipoDetenido: true` del sensor queda fuera
    completo (vibración y temperatura de un equipo parado no son su normal)."""
    out: dict[str, dict[str, Any]] = {}
    vals = lecturas.values() if isinstance(lecturas, dict) else (lecturas or [])
    for l in vals:
        if not isinstance(l, dict):
            continue
        sid = str(l.get("idSensor") or l.get("sensor") or "").strip().upper()
        dia = _dia(l)
        if not sid or not dia:
            continue
        s = out.setdefault(sid, {"idSensor": sid, "mh": "", "punto": "", "dias": {}, "detenidos": set()})
        mh = _mh(l.get("tagEquipo") or l.get("equipo"))
        if mh and not s["mh"]:
            s["mh"] = mh
        if l.get("puntoMedicion") and not s["punto"]:
            s["punto"] = str(l.get("puntoMedicion"))
        if l.get("equipoDetenido") is True:
            s["detenidos"].add(dia)
            continue
        d = s["dias"].setdefault(dia, {})
        for var, cfg in VARIABLES.items():
            for campo in cfg["campos"]:
                v = _num(l.get(campo))
                if v is not None:
                    d[var] = max(d.get(var, v), v)  # máximo del día si hay 2 archivos
    for s in out.values():
        for dia in s["detenidos"]:
            s["dias"].pop(dia, None)
    return out


def _z_robusto(base: np.ndarray, x: float, piso_abs: float) -> float:
    med = float(np.median(base))
    mad = float(np.median(np.abs(base - med))) * 1.4826
    escala = max(mad, abs(med) * PISO_RELATIVO, piso_abs)
    return (x - med) / escala


def _bosque_confirma(base_mat: np.ndarray, ultimo: np.ndarray, semilla: int = 7) -> bool | None:
    """IsolationForest entrenado con la línea base; True si el último día es atípico."""
    try:
        from sklearn.ensemble import IsolationForest  # BSD-3-Clause
    except Exception:
        return None
    clf = IsolationForest(n_estimators=200, contamination="auto", random_state=semilla)
    clf.fit(base_mat)
    return bool(clf.predict(ultimo.reshape(1, -1))[0] == -1)


def anomalia_sensor(dias: dict[str, dict[str, float]], usar_bosque: bool = True) -> dict[str, Any]:
    """Evalúa un sensor. `dias` = {YYYY-MM-DD: {var: valor}} (ya sin días detenidos)."""
    orden = sorted(dias)
    res: dict[str, Any] = {"anomalo": False, "score": 0.0, "desde": None, "variables": [], "metodo": "insuficiente",
                           "diasBase": 0, "ultimoDia": orden[-1] if orden else None}
    if len(orden) < BASE_MIN + PERSISTENCIA_MIN:
        return res
    recientes = orden[-VENTANA_RECIENTE:] if len(orden) >= BASE_MIN + VENTANA_RECIENTE else orden[-PERSISTENCIA_MIN:]
    base_dias = [d for d in orden if d < recientes[0]][-BASE_MAX:]
    res["diasBase"] = len(base_dias)
    variables = [v for v in VARIABLES if sum(1 for d in base_dias if v in dias[d]) >= BASE_MIN]
    if not variables:
        return res
    bases = {v: np.asarray([dias[d][v] for d in base_dias if v in dias[d]], dtype=float) for v in variables}
    por_dia = []
    for d in recientes:
        zs = {v: _z_robusto(bases[v], dias[d][v], VARIABLES[v]["piso"]) for v in variables if v in dias[d]}
        por_dia.append((d, zs))
    res["metodo"] = "zscore_robusto_mad"
    ultimo_z = por_dia[-1][1]
    res["score"] = round(max([0.0] + list(ultimo_z.values())), 2)
    # Racha de días anómalos que termina en la última lectura.
    racha = []
    for d, zs in reversed(por_dia):
        if zs and max(zs.values()) >= UMBRAL_Z:
            racha.append((d, zs))
        else:
            break
    if len(racha) < PERSISTENCIA_MIN:
        return res
    racha.reverse()
    vars_anom = [v for v in variables if any(zs.get(v, 0) >= UMBRAL_Z for _, zs in racha)]
    if usar_bosque and len(base_dias) >= BASE_BOSQUE:
        comunes = [v for v in variables if all(v in dias[d] for d in base_dias + [racha[-1][0]])]
        if comunes:
            mat = np.asarray([[dias[d][v] for v in comunes] for d in base_dias], dtype=float)
            conf = _bosque_confirma(mat, np.asarray([dias[racha[-1][0]][v] for v in comunes], dtype=float))
            if conf is not None:
                res["metodo"] = "zscore_robusto_mad+isolation_forest"
                if not conf:
                    return res
    res.update({"anomalo": True, "desde": racha[0][0], "variables": vars_anom})
    return res


def anomalias_por_equipo(lecturas: Any, limites_por_mh: dict[str, dict[str, Any]] | None = None,
                         ahora: datetime.datetime | None = None, usar_bosque: bool = True,
                         max_antiguedad_dias: int = 14) -> dict[str, dict[str, Any]]:
    """{mh: campos nuevos para resultados_predictivos_v1/{mh}}.

    anomaliaScore      z robusto del último día (el mayor de los sensores del equipo)
    anomaliaDesde      YYYY-MM-DD del primer día de la racha anómala (None si no hay)
    anomaliaVariables  ['rms', 'temperatura', 'aceleracion'] que se salieron
    anomaliaDetalle    método, umbral, si el rms ya cruzó la frontera B/C ISO y los sensores
    Un sensor sin lecturas en los últimos `max_antiguedad_dias` no se evalúa."""
    limites_por_mh = limites_por_mh or {}
    hoy = (ahora or datetime.datetime.now(datetime.timezone.utc)).date()
    por_mh: dict[str, list[dict[str, Any]]] = {}
    for sid, s in series_por_sensor(lecturas).items():
        if not s["mh"] or not s["dias"]:
            continue
        ultimo = max(s["dias"])
        try:
            antig = (hoy - datetime.date.fromisoformat(ultimo)).days
        except ValueError:
            continue
        if antig > max_antiguedad_dias:
            continue
        r = anomalia_sensor(s["dias"], usar_bosque=usar_bosque)
        if r["metodo"] == "insuficiente":
            continue
        rms_ult = s["dias"][ultimo].get("rms")
        por_mh.setdefault(s["mh"], []).append({"idSensor": sid, "punto": s["punto"], "rmsUltimo": rms_ult, **r})
    out: dict[str, dict[str, Any]] = {}
    for mh, sens in por_mh.items():
        anom = [x for x in sens if x["anomalo"]]
        lim = limites_por_mh.get(mh) or {}
        bc = _num(lim.get("bc"))
        rms_max = max([x["rmsUltimo"] for x in sens if x["rmsUltimo"] is not None], default=None)
        cruza = bool(bc is not None and rms_max is not None and rms_max >= bc)
        variables: list[str] = []
        for x in anom:
            variables += [v for v in x["variables"] if v not in variables]
        out[mh] = {
            "anomaliaScore": round(max(x["score"] for x in sens), 2),
            "anomaliaDesde": min(x["desde"] for x in anom) if anom else None,
            "anomaliaVariables": variables,
            "anomaliaDetalle": {
                "metodo": "zscore_robusto_mad+isolation_forest" if any("isolation" in x["metodo"] for x in sens) else "zscore_robusto_mad",
                "umbralZ": UMBRAL_Z,
                "persistenciaDias": PERSISTENCIA_MIN,
                "cruzaIsoBC": cruza,
                "limiteBC": bc,
                "rmsUltimo": rms_max,
                "sensores": [{"idSensor": x["idSensor"], "punto": x["punto"], "score": x["score"], "anomalo": x["anomalo"],
                              "desde": x["desde"], "variables": x["variables"], "diasBase": x["diasBase"],
                              "ultimoDia": x["ultimoDia"]} for x in sorted(sens, key=lambda y: -y["score"])][:8],
            },
        }
    return out
