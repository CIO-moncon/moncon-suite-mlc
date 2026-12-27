"""Pruebas del RUL probabilístico y del backtest (roadmap fase 1).

Se corre con:  python -m pytest scripts -q   (numpy; lifelines opcional)
No toca la red ni Firebase.
"""

import datetime
import json
import math
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import predictivo_nocturno as pn  # noqa: E402
import rul_probabilistico as rp  # noqa: E402
from rul_compartido import calcular_rul  # noqa: E402

DIA = 86400000
AHORA = datetime.datetime(2026, 12, 26, 12, 0, tzinfo=datetime.timezone.utc)
AHORA_MS = AHORA.timestamp() * 1000


def serie(vals, cada=14, ultima_hace=0):
    n = len(vals)
    return [{"ms": AHORA_MS - (ultima_hace + (n - 1 - i) * cada) * DIA, "val": v} for i, v in enumerate(vals)]


def test_lineal_da_rango_ordenado_y_cerca_del_rul_actual():
    rng = np.random.default_rng(1)
    vals = [2.0 + 0.02 * 14 * i + rng.normal(0, 0.05) for i in range(8)]
    r = rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS)
    det = calcular_rul(serie(vals), 4.5, AHORA_MS)
    assert r["rulModelo"] in ("lineal", "exponencial")
    assert r["rulP10"] <= r["rulP50"] <= r["rulP90"]
    assert abs(r["rulP50"] - det["dias"]) <= max(10, 0.25 * det["dias"])
    assert 0 <= r["probZonaD30d"] <= 1
    assert r["rulConfianza"] in ("alta", "media", "baja")


def test_exponencial_elegido_por_aic_y_llega_antes_que_la_recta():
    vals = [1.0 * math.exp(0.012 * 14 * i) for i in range(8)]  # 1,0 → 3,2 acelerando
    r = rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS)
    det = calcular_rul(serie(vals), 4.5, AHORA_MS)
    assert r["rulModelo"] == "exponencial"
    assert r["rulDetalle"]["aiccExponencial"] < r["rulDetalle"]["aiccLineal"]
    assert r["rulP50"] < det["dias"]  # la recta de las 8 últimas es optimista con una curva que acelera


def test_sobre_el_limite_es_un_hecho():
    r = rp.rul_probabilistico(serie([3.0, 5.0]), 4.5, AHORA_MS)
    assert (r["rulP10"], r["rulP50"], r["rulP90"], r["rulModelo"], r["probZonaD30d"]) == (0, 0, 0, "medido", 1.0)


def test_menos_de_tres_mediciones_no_proyecta():
    r = rp.rul_probabilistico(serie([2.0, 3.0]), 4.5, AHORA_MS)
    assert r["rulP50"] is None and r["rulConfianza"] == "insuficiente" and r["probZonaD30d"] is None


def test_estable_sin_cruce_a_la_vista():
    r = rp.rul_probabilistico(serie([2.0, 2.02, 1.98, 2.01, 2.0, 1.99]), 4.5, AHORA_MS)
    assert r["rulP50"] is None and r["rulP90"] is None
    assert r["probZonaD30d"] <= 0.05


def test_reproducible_con_la_misma_semilla():
    vals = [2.0, 2.3, 2.5, 2.9, 3.0, 3.4]
    assert rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS) == rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS)


def test_bootstrap_tambien_disponible():
    vals = [2.0, 2.3, 2.5, 2.9, 3.0, 3.4]
    r = rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS, metodo="bootstrap")
    assert r["rulDetalle"]["metodo"].startswith("bootstrap_residuos")
    assert r["rulP10"] <= r["rulP50"] <= r["rulP90"]


def test_weibull_numpy_recupera_parametros_con_censura():
    rng = np.random.default_rng(3)
    t = 100.0 * rng.weibull(2.0, 400)
    c = rng.uniform(20, 250, 400)
    dur, obs = np.minimum(t, c), (t <= c).astype(int)
    beta, eta = rp._weibull_mle_numpy(dur, obs)
    assert abs(beta - 2.0) < 0.3 and abs(eta - 100.0) < 12


def test_weibull_del_equipo_o_de_su_familia():
    hoy = AHORA_MS

    def f(d):
        return (AHORA - datetime.timedelta(days=d)).strftime("%Y-%m-%d")

    fallas = {"MH1001": [f(300), f(200), f(90)], "MH1002": [f(250), f(150), f(40)], "MH1003": [f(60)]}
    fam = {"MH1001": "Bombas", "MH1002": "Bombas", "MH1003": "Bombas"}
    w1 = rp.weibull_para_equipo("MH1001", fallas, fam, hoy)
    assert w1["fuente"] == "equipo" and w1["fallas"] == 2 and w1["censuras"] == 1 and round(w1["edadDias"]) == 90
    w3 = rp.weibull_para_equipo("MH1003", fallas, fam, hoy)
    assert w3["fuente"] == "familia" and w3["familia"] == "Bombas" and round(w3["edadDias"]) == 60
    assert rp.weibull_para_equipo("MH9999", fallas, {"MH9999": "Harneros"}, hoy) is None


def test_tope_weibull_acorta_el_rango():
    vals = [2.0 + 0.008 * 14 * i for i in range(8)]  # sube 0,008/día: ~ 200 días
    libre = rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS)
    corto = {"beta": 3.0, "eta": 60.0, "edadDias": 40.0, "fuente": "equipo", "fallas": 4, "censuras": 1}
    con = rp.rul_probabilistico(serie(vals), 4.5, AHORA_MS, corto)
    assert con["rulP90"] < libre["rulP50"]
    assert con["rulDetalle"]["tope"]["fuente"] == "equipo" and con["rulDetalle"]["fraccionTope"] > 0.5


def test_familia_igual_que_js():
    assert rp.clasificar_familia_equipo("Chancador primario") == "Chancadores"
    assert rp.clasificar_familia_equipo("Bomba de pulpa") == "Bombas"
    assert rp.clasificar_familia_equipo("Algo raro") == "Otros"


def _registro(dias_atras, v):
    return {"fecha": (AHORA - datetime.timedelta(days=dias_atras)).strftime("%Y-%m-%d"),
            "points": [{"componente": "Motor", "punto": "LA", "vib": v}]}


def test_nocturno_agrega_campos_nuevos_sin_tocar_los_actuales():
    meds = {f"r{i}": _registro(150 - 30 * i, 2.0 + 0.3 * i) for i in range(6)}
    res = pn.analizar_equipos({"MH2704": {"descripcion": "Chancador primario"}}, {"MH2704": meds}, {}, AHORA)["MH2704"]
    for k in ("rulDias", "rulUnidad", "rulLimite", "rulNorma", "rulSuperado", "rulTendenciaFirme", "pronostico", "puntos"):
        assert k in res
    assert res["rulUnidad"] == "dias" and abs(res["rulDias"] - 360) <= 8
    for k in ("rulP10", "rulP50", "rulP90", "rulModelo", "rulConfianza", "probZonaD30d", "rulProbabilistico"):
        assert k in res
    assert res["rulP10"] <= res["rulP50"] <= res["rulP90"]
    assert "rulP50" in res["puntos"][0] and "rulDetalle" not in res["puntos"][0]
    # RTDB no acepta Infinity ni NaN.
    json.dumps(res, allow_nan=False)


def test_nocturno_usa_paradas_como_tope():
    def f(d):
        return (AHORA - datetime.timedelta(days=d)).strftime("%Y-%m-%d")
    meds = {f"r{i}": _registro(140 - 14 * i, 2.0 + 0.05 * i) for i in range(8)}
    det = {f"d{i}": {"mh": "MH3001", "fecha": f(d), "tipo": "IMPREVISTA"} for i, d in enumerate([400, 330, 260, 190, 120])}
    res = pn.analizar_equipos({"MH3001": {"descripcion": "Bomba"}}, {"MH3001": meds}, det, AHORA)["MH3001"]
    tope = res["rulProbabilistico"]["tope"]
    assert tope["fuente"] == "equipo" and tope["fallas"] == 4
