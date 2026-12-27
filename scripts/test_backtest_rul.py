"""Pruebas del backtest del RUL probabilístico (roadmap fase 1).

Se corre con:  python -m pytest scripts -q   (numpy). No toca la red ni Firebase.
"""

import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import backtest_rul as bt  # noqa: E402


def test_backtest_sintetico_mide_cobertura_y_error():
    d = bt.generar_sinteticos(semilla=7)
    r = bt.backtest(d["activos"], d["tag_meds"], d["detenciones"], d["hallazgos"], muestras=400)
    assert r["equipos"] == 12 and r["cortesConP50"] > 200
    assert 0.65 <= r["coberturaP10P90"] <= 0.95
    assert r["errorRelativoMedianoP50"] < 0.4
    assert r["brierProb30d"] < 0.15


def test_backtest_eventos_paradas_y_hallazgos_cerrados():
    det = {"a": {"mh": "MH 1234", "fecha": "2026-03-01", "tipo": "IMPREVISTA"}, "b": {"mh": "MH1234", "fecha": "2026-04-01", "tipo": "PLANIFICADA"}}
    hal = {"x": {"equipo": "MH1234", "estado": "Resuelta", "fechaResuelto": "2026-05-01"},
           "y": {"equipo": "MH1234", "estado": "DESCARTADO", "fechaResuelto": "2026-06-01"},
           "z": {"equipo": "MH1234", "estado": "RESUELTO", "fechaResuelto": "2026-07-01", "resultadoIntervencion": "falsa_alarma"},
           "w": {"equipo": "MH1234", "estado": "ACTIVO", "fechaResuelto": ""}}
    ev = bt.eventos_por_equipo(det, hal)["MH1234"]
    assert [e["tipo"] for e in ev] == ["falla", "intervencion"]


def test_backtest_escribe_informe(tmp_path):
    r = bt.main(["--sintetico", "--salida", str(tmp_path), "--muestras", "200"])
    md = (tmp_path / "backtest-rul.md").read_text(encoding="utf-8")
    assert "Cobertura P10–P90" in md
    assert json.loads((tmp_path / "backtest-rul.json").read_text(encoding="utf-8"))["cortes"] == r["cortes"]


def test_backtest_es_solo_lectura():
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "backtest_rul.py"), encoding="utf-8").read()
    assert not re.search(r"requests\.(patch|put|post|delete)|\.(patch|put|post|delete)\(", src)
    wf = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".github", "workflows", "backtest-rul.yml")
    y = open(wf, encoding="utf-8").read()
    assert "workflow_dispatch" in y and "schedule" not in y and "contents: read" in y
    assert "--produccion" in y and "upload-artifact" in y
