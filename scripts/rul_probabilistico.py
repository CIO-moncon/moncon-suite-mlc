#!/usr/bin/env python3
"""
rul_probabilistico.py — RUL con incertidumbre para el análisis nocturno (roadmap fase 1)
----------------------------------------------------------------------------------------
Para cada serie equipo + punto + eje (o el máximo global del equipo por fecha):
  1. Usa días reales (fecha de cada medición) y la frontera C/D ISO 20816 del
     equipo (resolver_limites_vibracion_equipo de rul_compartido.py).
  2. Mismos criterios de datos suficientes que el RUL actual: últimas
     VENTANA_RUL (8) mediciones, al menos 3 para proyectar, sobre el límite =
     0 días (es un hecho, no una proyección) y sin alza (pendiente lineal
     <= PENDIENTE_MIN_RUL) = sin cruce a la vista.
  3. Ajusta un modelo lineal (y = a + b·t) y uno exponencial (y = e^(a + b·t))
     y elige por AICc (con 3 parámetros cada uno AIC, AICc y BIC ordenan igual;
     se publican los tres). Empate → lineal.
  4. Incertidumbre por muestreo (semilla fija → resultado reproducible):
     regresión bayesiana simple con prior no informativo (por defecto) o
     bootstrap de residuos (metodo="bootstrap"), mezclando lineal y
     exponencial según sus pesos de Akaike. Entrega P10 / P50 / P90 de los días
     DESDE HOY hasta que la curva entra a zona D y la probabilidad de entrar
     antes de 30 días. En el backtest sintético (scripts/backtest_rul.py) el
     bayesiano cubrió 73-83 % con el intervalo P10-P90 (objetivo 80 %) y el
     bootstrap 68-79 %.
  5. Tope Weibull: si el equipo (o su familia) tiene fallas en Paradas, se
     ajusta un Weibull con censura (lifelines MIT si está; si no, máxima
     verosimilitud con numpy) y cada muestra se limita por un tiempo a falla
     sorteado de la vida remanente condicionada a la edad desde la última falla.
     Solo se aplica cuando se conoce esa edad (el equipo tiene al menos una falla).

Solo numpy (y lifelines opcional). No toca la red.
"""

from __future__ import annotations

import datetime
import math
import re
from typing import Any

import numpy as np

from rul_compartido import DIA, PENDIENTE_MIN_RUL, VENTANA_RUL, calcular_rul

MUESTRAS_BOOTSTRAP = 1000
SEMILLA = 20261226
HORIZONTE_PROB_DIAS = 30
MIN_MEDICIONES = 3
MIN_INTERVALOS_WEIBULL = 2

CAMPOS_VACIOS = {
    "rulP10": None,
    "rulP50": None,
    "rulP90": None,
    "rulModelo": None,
    "rulConfianza": "insuficiente",
    "probZonaD30d": None,
}


# ---------------------------------------------------------------------------
# Familias de equipos (copia de clasificarFamiliaEquipo en js/confiabilidad-core.js)
# ---------------------------------------------------------------------------
def _norm(txt: str) -> str:
    import unicodedata

    s = unicodedata.normalize("NFD", str(txt or ""))
    return "".join(c for c in s if unicodedata.category(c) != "Mn").lower()


def clasificar_familia_equipo(descripcion: str = "", componente: str = "", area: str = "") -> str:
    t = _norm(f"{descripcion} {componente} {area}")
    reglas = [
        (r"hpgr|molino|sag|bolas", "Molinos / HPGR"),
        (r"chancad|triturad|cono|mandibula", "Chancadores"),
        (r"correa|faja|alimentad|apilad|polea", "Correas / Alimentadores"),
        (r"harner|criba|zarand", "Harneros"),
        (r"bomba|hidrocicl", "Bombas"),
        (r"reductor|engran|caja|transmis|tambor", "Reductores / Transmisión"),
        (r"ssee|litr|lidb|sept|tablero|transformad|electric|breaker|cable", "Sistemas Eléctricos"),
        (r"ventilad|colector|soplad|extractor", "Ventiladores / Colectores"),
    ]
    for pat, fam in reglas:
        if re.search(pat, t):
            return fam
    return "Otros"


def familia_de_activo(activo: dict[str, Any] | None) -> str:
    a = activo if isinstance(activo, dict) else {}
    return clasificar_familia_equipo(a.get("descripcion") or a.get("tipo") or "", a.get("nombre") or "", "")


# ---------------------------------------------------------------------------
# Ajustes
# ---------------------------------------------------------------------------
def _criterios(y: np.ndarray, yhat: np.ndarray, k: int = 3) -> dict[str, float]:
    n = len(y)
    rss = float(np.sum((y - yhat) ** 2))
    rss = max(rss, 1e-12 * max(1.0, float(np.sum(y ** 2))))
    ll = n * math.log(rss / n)
    aic = ll + 2 * k
    aicc = aic + (2 * k * (k + 1) / (n - k - 1) if n - k - 1 > 0 else 2 * k * (k + 1))
    bic = ll + k * math.log(n)
    return {"aic": aic, "aicc": aicc, "bic": bic, "rss": rss}


def ajustar_modelos(x: np.ndarray, y: np.ndarray) -> dict[str, Any]:
    """Ajusta lineal y exponencial. Devuelve el elegido y los criterios de ambos."""
    b, a = np.polyfit(x, y, 1)
    yhat_l = a + b * x
    out: dict[str, Any] = {
        "lineal": {"a": float(a), "b": float(b), "yhat": yhat_l, **_criterios(y, yhat_l)},
        "exponencial": None,
    }
    if np.all(y > 0):
        ly = np.log(y)
        be, ae = np.polyfit(x, ly, 1)
        yhat_e = np.exp(ae + be * x)
        out["exponencial"] = {"a": float(ae), "b": float(be), "yhat": yhat_e, "lyhat": ae + be * x, **_criterios(y, yhat_e)}
    elegido = "lineal"
    if out["exponencial"] is not None and out["exponencial"]["aicc"] < out["lineal"]["aicc"] - 1e-9:
        elegido = "exponencial"
    out["elegido"] = elegido
    return out


def _ols_vectorizado(x: np.ndarray, Y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Recta por mínimos cuadrados para cada fila de Y (B × n). Devuelve (a, b)."""
    xm = x.mean()
    dx = x - xm
    sxx = float(np.sum(dx * dx))
    ym = Y.mean(axis=1)
    b = (Y - ym[:, None]) @ dx / sxx
    a = ym - b * xm
    return a, b


def _posterior_recta(x: np.ndarray, y: np.ndarray, cuantas: int, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """Muestras de (a, b) de la regresión bayesiana con prior no informativo
    (Gelman, BDA cap. 14): σ² ~ Inv-χ²(n-2, s²) y (a, b) | σ² ~ N(β̂, σ²(XᵀX)⁻¹).
    Con pocas mediciones las colas son anchas (t de Student con n-2 g.l.)."""
    n = len(x)
    X = np.column_stack([np.ones(n), x])
    xtx_inv = np.linalg.inv(X.T @ X)
    beta = xtx_inv @ X.T @ y
    gl = max(n - 2, 1)
    s2 = float(np.sum((y - X @ beta) ** 2)) / gl
    s2 = max(s2, 1e-12 * max(1.0, float(np.mean(y ** 2))))
    sigma2 = gl * s2 / rng.chisquare(gl, size=cuantas)
    L = np.linalg.cholesky(xtx_inv)
    z = rng.standard_normal((cuantas, 2))
    draws = beta[None, :] + (z @ L.T) * np.sqrt(sigma2)[:, None]
    return draws[:, 0], draws[:, 1]


def _dias_cruce(modelo: str, a: np.ndarray, b: np.ndarray, umbral: float, x_ahora: float) -> np.ndarray:
    """Días desde `x_ahora` hasta que la curva supera `umbral` (inf si no sube)."""
    with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
        if modelo == "lineal":
            sube = b > PENDIENTE_MIN_RUL
            t = (umbral - a) / b
        else:
            y_ahora = np.exp(a + b * x_ahora)
            sube = (b > 0) & (y_ahora * b > PENDIENTE_MIN_RUL)
            t = (math.log(umbral) - a) / b
        d = np.where(sube, t - x_ahora, np.inf)
    return np.where(np.isfinite(d), np.maximum(d, 0.0), np.inf)


# ---------------------------------------------------------------------------
# Weibull con censura
# ---------------------------------------------------------------------------
def _weibull_mle_numpy(dur: np.ndarray, obs: np.ndarray) -> tuple[float, float] | None:
    """MLE de Weibull con censura a la derecha por verosimilitud perfilada en β."""
    dur = np.asarray(dur, dtype=float)
    obs = np.asarray(obs, dtype=float)
    r = float(obs.sum())
    if r < 1 or np.any(dur <= 0):
        return None
    lt = np.log(dur)

    def perfil(beta: float) -> float:
        s = float(np.sum(dur ** beta))
        eta_b = s / r  # eta^beta
        return r * math.log(beta) - r * math.log(eta_b) + (beta - 1) * float(np.sum(obs * lt)) - r

    lo, hi = math.log(0.05), math.log(20.0)
    g = (math.sqrt(5) - 1) / 2
    c, d = hi - g * (hi - lo), lo + g * (hi - lo)
    fc, fd = perfil(math.exp(c)), perfil(math.exp(d))
    for _ in range(80):
        if fc > fd:
            hi, d, fd = d, c, fc
            c = hi - g * (hi - lo)
            fc = perfil(math.exp(c))
        else:
            lo, c, fc = c, d, fd
            d = lo + g * (hi - lo)
            fd = perfil(math.exp(d))
    beta = math.exp((lo + hi) / 2)
    eta = (float(np.sum(dur ** beta)) / r) ** (1 / beta)
    return beta, eta


def ajustar_weibull(duraciones: list[float], observados: list[int]) -> dict[str, Any] | None:
    dur = np.asarray([max(float(d), 0.5) for d in duraciones], dtype=float)
    obs = np.asarray(observados, dtype=int)
    if int(obs.sum()) < MIN_INTERVALOS_WEIBULL:
        return None
    metodo = "numpy_mle"
    res = None
    try:
        from lifelines import WeibullFitter  # MIT

        wf = WeibullFitter().fit(dur, event_observed=obs)
        res = (float(wf.rho_), float(wf.lambda_))
        metodo = "lifelines"
    except Exception:
        res = _weibull_mle_numpy(dur, obs)
    if not res or not all(math.isfinite(v) and v > 0 for v in res):
        return None
    beta, eta = res
    return {"beta": round(beta, 3), "eta": round(eta, 1), "fallas": int(obs.sum()), "censuras": int(len(obs) - obs.sum()),
            "metodo": metodo}


def _dias_iso(fechas: list[str]) -> list[float]:
    out = set()
    for f in fechas or []:
        s = str(f or "")[:10]
        try:
            out.add(datetime.datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc).timestamp() * 1000.0)
        except ValueError:
            pass
    return sorted(out)


def intervalos_falla(fechas: list[str], ahora_ms: float) -> tuple[list[float], list[int], float | None]:
    """Intervalos entre fallas (observados) + suspensión desde la última (censura)."""
    ms = _dias_iso(fechas)
    if not ms:
        return [], [], None
    dur = [(b - a) / DIA for a, b in zip(ms, ms[1:])]
    obs = [1] * len(dur)
    edad = max(0.0, (ahora_ms - ms[-1]) / DIA)
    if edad > 0:
        dur.append(edad)
        obs.append(0)
    return dur, obs, edad


def weibull_para_equipo(mh: str, fallas_por_mh: dict[str, list[str]], familia_por_mh: dict[str, str],
                        ahora_ms: float) -> dict[str, Any] | None:
    """Weibull del equipo si tiene >= 2 intervalos observados; si no, de su familia.
    `edadDias` = días desde la última falla del equipo (None si no tiene fallas)."""
    dur, obs, edad = intervalos_falla(fallas_por_mh.get(mh, []), ahora_ms)
    w = ajustar_weibull(dur, obs) if sum(obs) >= MIN_INTERVALOS_WEIBULL else None
    fuente = "equipo"
    if w is None:
        fam = familia_por_mh.get(mh)
        d_f: list[float] = []
        o_f: list[int] = []
        for otro, f in fallas_por_mh.items():
            if familia_por_mh.get(otro) != fam:
                continue
            d, o, _ = intervalos_falla(f, ahora_ms)
            d_f += d
            o_f += o
        w = ajustar_weibull(d_f, o_f)
        fuente = "familia"
        if w:
            w["familia"] = fam
    if w is None:
        return None
    return {**w, "fuente": fuente, "edadDias": round(edad, 1) if edad is not None else None}


def muestras_vida_remanente(w: dict[str, Any], edad: float, n: int, rng: np.random.Generator) -> np.ndarray:
    """Vida remanente Weibull condicionada a haber sobrevivido `edad` días."""
    beta, eta = float(w["beta"]), float(w["eta"])
    u = rng.random(n)
    return eta * ((edad / eta) ** beta - np.log(u)) ** (1 / beta) - edad


# ---------------------------------------------------------------------------
# RUL probabilístico de una serie
# ---------------------------------------------------------------------------
def _pct(d: np.ndarray, q: float) -> int | None:
    """Cuantil `q` de los días; None si cae en la cola sin cruce (infinito)."""
    v = float(np.quantile(np.where(np.isfinite(d), d, _SIN_CRUCE), q))
    if v >= _SIN_CRUCE / 2:
        return None
    return int(math.floor(v + 0.5))


_SIN_CRUCE = 1e12


def _confianza(n: int, antig: float, p10: int | None, p50: int | None, p90: int | None) -> str:
    if p50 is None:
        return "baja"
    ancho = math.inf if (p90 is None or p10 is None) else (p90 - p10) / max(p50, 1)
    if n >= 5 and antig <= 30 and ancho <= 1.0:
        return "alta"
    if n >= 4 and antig <= 60 and ancho <= 2.5:
        return "media"
    return "baja"


def rul_probabilistico(pts: list[dict[str, Any]], umbral: float, ahora_ms: float, weibull: dict[str, Any] | None = None,
                       muestras: int = MUESTRAS_BOOTSTRAP, semilla: int = SEMILLA,
                       ventana: int = VENTANA_RUL, metodo: str = "bayesiano") -> dict[str, Any]:
    """Campos nuevos del RUL con incertidumbre para una serie [{ms, val}].

    Devuelve siempre las llaves de CAMPOS_VACIOS más `rulDetalle` (o None)."""
    det = calcular_rul(pts, umbral, ahora_ms, ventana)
    if not det:
        return {**CAMPOS_VACIOS, "rulDetalle": None}
    if det["superado"]:
        return {"rulP10": 0, "rulP50": 0, "rulP90": 0, "rulModelo": "medido", "rulConfianza": "alta",
                "probZonaD30d": 1.0, "rulDetalle": {"mediciones": det["n"], "nota": "Última medición sobre el límite C/D."}}
    if det["n"] < MIN_MEDICIONES:
        return {**CAMPOS_VACIOS, "rulDetalle": None}

    p = sorted([q for q in pts if q and q.get("val") is not None and math.isfinite(float(q["val"]))], key=lambda q: q["ms"])[-ventana:]
    t0 = p[0]["ms"]
    x = np.asarray([(q["ms"] - t0) / DIA for q in p], dtype=float)
    y = np.asarray([float(q["val"]) for q in p], dtype=float)
    if np.ptp(x) <= 0:
        return {**CAMPOS_VACIOS, "rulDetalle": None}
    x_ahora = (ahora_ms - t0) / DIA
    antig = max(0.0, (ahora_ms - p[-1]["ms"]) / DIA)
    n = len(y)

    aj = ajustar_modelos(x, y)
    modelo = aj["elegido"]
    rng = np.random.default_rng(semilla)
    # Promedio de modelos: cada muestra sale del lineal o del exponencial según
    # su peso de Akaike (AICc). Si los dos ajustan parecido, el rango se abre en
    # vez de apostar todo a uno (el backtest sintético lo calibró así).
    pesos = {"lineal": 1.0, "exponencial": 0.0}
    if aj["exponencial"] is not None:
        d = aj["exponencial"]["aicc"] - aj["lineal"]["aicc"]
        w_exp = 1.0 / (1.0 + math.exp(min(max(d / 2.0, -50.0), 50.0)))
        pesos = {"lineal": 1.0 - w_exp, "exponencial": w_exp}
    n_exp = int(round(muestras * pesos["exponencial"]))
    partes = []
    for nombre, cuantas in (("lineal", muestras - n_exp), ("exponencial", n_exp)):
        if cuantas <= 0:
            continue
        m = aj[nombre]
        base, ajuste = (y, m["yhat"]) if nombre == "lineal" else (np.log(y), m["lyhat"])
        if metodo == "bayesiano":
            a_b, b_b = _posterior_recta(x, base, cuantas, rng)
        else:
            # Residuos centrados e inflados por grados de libertad (n / (n - 2)).
            res = base - ajuste
            res = (res - res.mean()) * math.sqrt(n / max(n - 2, 1))
            idx = rng.integers(0, n, size=(cuantas, n))
            a_b, b_b = _ols_vectorizado(x, ajuste[None, :] + res[idx])
        partes.append(_dias_cruce(nombre, a_b, b_b, float(umbral), x_ahora))
    dias = np.concatenate(partes)

    tope = None
    frac_tope = 0.0
    if weibull and weibull.get("edadDias") is not None:
        vida = muestras_vida_remanente(weibull, float(weibull["edadDias"]), muestras, rng)
        frac_tope = float(np.mean(vida < dias))
        dias = np.minimum(dias, vida)
        tope = {k: weibull.get(k) for k in ("fuente", "familia", "beta", "eta", "fallas", "censuras", "edadDias", "metodo") if weibull.get(k) is not None}

    prob30 = round(float(np.mean(dias <= HORIZONTE_PROB_DIAS)), 2)
    detalle = {
        "mediciones": n,
        "antiguedadDias": round(antig, 1),
        "aicLineal": round(aj["lineal"]["aic"], 2),
        "aiccLineal": round(aj["lineal"]["aicc"], 2),
        "bicLineal": round(aj["lineal"]["bic"], 2),
        "aicExponencial": round(aj["exponencial"]["aic"], 2) if aj["exponencial"] else None,
        "aiccExponencial": round(aj["exponencial"]["aicc"], 2) if aj["exponencial"] else None,
        "bicExponencial": round(aj["exponencial"]["bic"], 2) if aj["exponencial"] else None,
        "pesoLineal": round(pesos["lineal"], 3),
        "pesoExponencial": round(pesos["exponencial"], 3),
        "metodo": f"{'bayesiano_no_informativo' if metodo == 'bayesiano' else 'bootstrap_residuos'}_promedio_modelos",
        "muestras": muestras,
        "semilla": semilla,
        "umbral": float(umbral),
        "tope": tope,
        "fraccionTope": round(frac_tope, 3),
    }
    # Sin alza en la regresión lineal (mismo criterio que calcularRul): no hay
    # cruce a la vista; se publica solo la probabilidad a 30 días.
    if det["dias"] is None and not det["yaCruzo"]:
        return {"rulP10": None, "rulP50": None, "rulP90": None, "rulModelo": modelo, "rulConfianza": "baja",
                "probZonaD30d": prob30, "rulDetalle": {**detalle, "nota": "Sin alza: sin cruce a la vista."}}
    p10, p50, p90 = _pct(dias, 0.10), _pct(dias, 0.50), _pct(dias, 0.90)
    return {
        "rulP10": p10,
        "rulP50": p50,
        "rulP90": p90,
        "rulModelo": modelo,
        "rulConfianza": _confianza(n, antig, p10, p50, p90),
        "probZonaD30d": prob30,
        "rulDetalle": detalle,
    }
