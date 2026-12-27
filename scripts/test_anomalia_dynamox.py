"""Pruebas de la detección de comportamiento anómalo Dynamox (roadmap fase 4).

python -m pytest scripts/test_anomalia_dynamox.py -q   (sin red ni Firebase)
"""

import datetime
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import anomalia_dynamox as ad  # noqa: E402
import predictivo_nocturno as pn  # noqa: E402

AHORA = datetime.datetime(2026, 12, 26, 12, 0, tzinfo=datetime.timezone.utc)


def dia(atras: int) -> str:
    return (AHORA.date() - datetime.timedelta(days=atras)).isoformat()


def lecturas(sid="DX1", mh="MH3304", n=40, rms=None, temp=None, detenidos=(), semilla=3, punto="01 LA"):
    """Lecturas diarias como las deja el import de tendencias (una por métrica y día)."""
    rng = np.random.default_rng(semilla)
    rms = rms if rms is not None else list(rng.normal(2.0, 0.12, n))
    temp = temp if temp is not None else list(rng.normal(45.0, 0.8, n))
    out = {}
    for i in range(n):
        d = dia(n - 1 - i)
        det = i in detenidos
        vel = {"idSensor": sid, "tagEquipo": mh, "puntoMedicion": punto, "fechaHoraDescarga": d,
               "metrica": "velocidad", "equipoDetenido": det}
        if not det:
            vel["rms"] = round(float(rms[i]), 3)
        out[f"{sid}_{d}_vel"] = vel
        out[f"{sid}_{d}_temp"] = {"idSensor": sid, "tagEquipo": mh, "fechaHoraDescarga": d, "metrica": "temperatura",
                                  "temperatura": round(float(temp[i]), 2), "equipoDetenido": False}
    return out


def test_comportamiento_normal_no_marca():
    for semilla in range(40):
        r = ad.anomalias_por_equipo(lecturas(semilla=semilla), {"MH3304": {"bc": 4.5}}, AHORA)
        assert r["MH3304"]["anomaliaDesde"] is None, semilla
        assert r["MH3304"]["anomaliaVariables"] == []


def test_alza_sostenida_bajo_iso_se_detecta_con_fecha_de_inicio():
    rng = np.random.default_rng(5)
    rms = list(rng.normal(2.0, 0.1, 40))
    for i in range(36, 40):
        rms[i] = 3.2 + (i - 36) * 0.1  # sube 1,2 mm/s los últimos 4 días, aún bajo B/C 4,5
    r = ad.anomalias_por_equipo(lecturas(rms=rms), {"MH3304": {"bc": 4.5}}, AHORA)["MH3304"]
    assert r["anomaliaDesde"] == dia(3)
    assert r["anomaliaVariables"] == ["rms"]
    assert r["anomaliaScore"] >= ad.UMBRAL_Z
    assert r["anomaliaDetalle"]["cruzaIsoBC"] is False
    assert r["anomaliaDetalle"]["sensores"][0]["idSensor"] == "DX1"


def test_pico_de_un_dia_no_basta():
    rng = np.random.default_rng(6)
    rms = list(rng.normal(2.0, 0.1, 40))
    rms[-1] = 4.0
    r = ad.anomalias_por_equipo(lecturas(rms=rms), {}, AHORA)["MH3304"]
    assert r["anomaliaDesde"] is None
    assert r["anomaliaScore"] >= ad.UMBRAL_Z  # el score sí muestra el pico


def test_dias_detenidos_no_entran_ni_disparan():
    # Los días con el equipo detenido tienen temperatura baja (equipo frío): no deben marcar.
    n = 40
    rng = np.random.default_rng(8)
    temp = list(rng.normal(45.0, 0.8, n))
    for i in (37, 38, 39):
        temp[i] = 20.0
    r = ad.anomalias_por_equipo(lecturas(temp=temp, detenidos=(37, 38, 39)), {}, AHORA)["MH3304"]
    assert r["anomaliaDesde"] is None
    s = ad.series_por_sensor(lecturas(detenidos=(37, 38, 39)))["DX1"]
    assert dia(0) not in s["dias"] and dia(0) in s["detenidos"]


def test_temperatura_tambien_cuenta():
    n = 40
    rng = np.random.default_rng(9)
    temp = list(rng.normal(45.0, 0.6, n))
    temp[-3:] = [55.0, 56.0, 57.0]
    r = ad.anomalias_por_equipo(lecturas(temp=temp), {}, AHORA)["MH3304"]
    assert r["anomaliaVariables"] == ["temperatura"]
    assert r["anomaliaDesde"] == dia(2)


def test_pocos_datos_o_sensor_viejo_no_publica():
    assert ad.anomalias_por_equipo(lecturas(n=8), {}, AHORA) == {}
    viejo = {k: {**v, "fechaHoraDescarga": "2026-01-0" + str(1 + i % 9)} for i, (k, v) in enumerate(lecturas().items())}
    assert ad.anomalias_por_equipo(viejo, {}, AHORA) == {}


def test_cruza_iso_bc_se_informa():
    rms = [5.0] * 40
    r = ad.anomalias_por_equipo(lecturas(rms=rms), {"MH3304": {"bc": 4.5}}, AHORA)["MH3304"]
    assert r["anomaliaDetalle"]["cruzaIsoBC"] is True


def test_isolation_forest_tiene_mas_falsos_positivos_con_pocos_datos():
    """Justifica la elección: IsolationForest solo (2 días seguidos atípicos) marca series
    normales; el z robusto con persistencia no."""
    from sklearn.ensemble import IsolationForest

    rng = np.random.default_rng(1)
    fp_if = fp_z = 0
    for _ in range(60):
        n = int(rng.integers(20, 60))
        x = np.c_[rng.normal(2.0, 0.15, n), rng.normal(45, 1.2, n)]
        p = IsolationForest(random_state=0).fit(x[:-7]).predict(x[-7:])
        fp_if += int(p[-1] == -1 and p[-2] == -1)
        dias = {dia(n - 1 - i): {"rms": float(x[i, 0]), "temperatura": float(x[i, 1])} for i in range(n)}
        fp_z += int(ad.anomalia_sensor(dias)["anomalo"])
    assert fp_z == 0
    assert fp_if > fp_z


def test_nightly_agrega_campos_nuevos_sin_tocar_los_demas():
    activos = {"MH3304": {"area": "CHANCADO"}, "MH9999": {"area": "X"}}
    rng = np.random.default_rng(5)
    rms = list(rng.normal(2.0, 0.1, 40))
    rms[-3:] = [3.4, 3.5, 3.6]
    base = pn.analizar_equipos(activos, {}, {}, AHORA)
    con = pn.analizar_equipos(activos, {}, {}, AHORA, lecturas_dynamox=lecturas(rms=rms))
    for k, v in base["MH3304"].items():
        assert con["MH3304"][k] == v, k
    assert con["MH3304"]["anomaliaDesde"] == dia(2)
    assert "anomaliaScore" not in con["MH9999"]  # sin Dynamox: no se inventan campos
    assert set(con["MH3304"]) - set(base["MH3304"]) == {"anomaliaScore", "anomaliaDesde", "anomaliaVariables", "anomaliaDetalle"}


def test_nightly_solo_escribe_en_resultados_predictivos():
    src = open(os.path.join(os.path.dirname(__file__), "predictivo_nocturno.py"), encoding="utf-8").read()
    assert src.count("requests.patch(") == 1 and "requests.put(" not in src and "requests.delete(" not in src
    assert "resultados_predictivos_v1.json" in src
    assert "requests" not in open(os.path.join(os.path.dirname(__file__), "anomalia_dynamox.py"), encoding="utf-8").read()
