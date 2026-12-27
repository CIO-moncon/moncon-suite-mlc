"""Pruebas del informe mensual automático (roadmap fase 4).

python -m pytest scripts/test_informe_mensual.py -q   (sin red ni Firebase)
"""

import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pytest  # noqa: E402

# El nightly corre `pytest scripts` solo con requirements-predictivo: ahí se omiten.
# El CI (ci.yml) instala matplotlib, reportlab y pypdf y las corre siempre.
for _mod in ("matplotlib", "reportlab", "pypdf"):
    pytest.importorskip(_mod)

import informe_mensual as im  # noqa: E402

ZONA = im.ZONA


def texto_pdf(ruta: str) -> str:
    from pypdf import PdfReader  # BSD-3-Clause, solo en pruebas

    return "\n".join(p.extract_text() or "" for p in PdfReader(ruta).pages)


def validar_formato(texto: str) -> None:
    assert texto.strip()
    for malo in ("undefined", "None", "NaN", "nan ", "null", "Infinity"):
        assert malo not in texto, malo
    iso = re.findall(r"\b\d{4}-\d{2}-\d{2}\b", texto)
    assert not iso, f"fechas ISO en el PDF: {iso[:5]}"
    # Punto decimal: un punto entre dígitos que NO es separador de miles (3 dígitos).
    dec = re.findall(r"\d\.(?:\d{1,2}|\d{4,})(?!\d)", texto)
    assert not dec, f"punto decimal en el PDF: {dec[:5]}"
    assert re.search(r"\b\d{2}-\d{2}-\d{4}\b", texto)


def test_pdf_sintetico_con_identidad_y_formato_chileno(tmp_path):
    ruta = im.main(["--sintetico", "--mes", "2026-12", "--salida", str(tmp_path)])
    assert ruta.endswith("informe-mensual-2026-12.pdf") and os.path.getsize(ruta) > 20000
    t = texto_pdf(ruta)
    validar_formato(t)
    for s in ("Informe mensual de monitoreo de condición", "Diciembre 2026", "del 01-12-2026 al 31-12-2026",
              "1. Hallazgos", "2. Ciclos de medición", "3. Órdenes SAP del mes", "4. Paradas y confiabilidad",
              "5. RUL y comportamiento anómalo", "6. Backtest RUL", "Página 1 de", "76,7%", "sin cruzar todavía"):
        assert s in t, s
    assert re.search(r"\d+,\d", t)  # hay decimales y van con coma


def test_backtest_desde_artefacto(tmp_path):
    bt = {"cortes": 12, "equipos": 3, "coberturaP10P90": 0.812, "coberturaObjetivo": 0.8, "maeP50Dias": 7.25,
          "sesgoP50Dias": -1.5, "brierProb30d": 0.0712, "porConfianza": {"alta": {"cortes": 5, "cobertura": 0.8, "maeP50": 3.5}}}
    j = tmp_path / "backtest-rul.json"
    j.write_text(json.dumps(bt), encoding="utf-8")
    ruta = im.main(["--sintetico", "--mes", "2026-11", "--salida", str(tmp_path), "--backtest-json", str(j)])
    t = texto_pdf(ruta)
    validar_formato(t)
    assert "81,2%" in t and "7,3" in t and "-1,5" in t and "Noviembre 2026" in t


def test_sin_datos_no_rompe_ni_deja_vacios(tmp_path):
    r = im.calcular_mes({}, "2026-02", ahora=datetime.datetime(2026, 3, 1, 8, tzinfo=ZONA))
    ruta = im.generar_pdf(r, str(tmp_path / "vacio.pdf"), "prueba")
    t = texto_pdf(ruta)
    validar_formato(t)
    assert "s/i" in t and "6. Backtest RUL" not in t and "del 01-02-2026 al 28-02-2026" in t


def test_calculo_del_mes():
    d = im.generar_sinteticos("2026-12")
    r = im.calcular_mes(d, "2026-12", ahora=datetime.datetime(2027, 1, 1, 8, tzinfo=ZONA))
    assert r["hallazgos"]["nuevos"] == 22
    assert r["sap"]["total"] == 30 and abs(r["sap"]["cumplimiento"] - 23 / 30) < 1e-9
    assert r["paradas"]["imprevistas"] == sum(1 for x in d["detenciones"].values() if x["tipo"] == "IMPREVISTA" and x["fecha"].startswith("2026-12"))
    assert [a["mh"] for a in r["anomalias"]] == ["MH3302", "MH3305"]
    assert r["rul"][0]["p50"] <= r["rul"][-1]["p50"]


def test_formato_y_mes_anterior():
    assert im.num_cl(1234.56, 1) == "1.234,6"
    assert im.num_cl(0.5, 2) == "0,5"
    assert im.num_cl(7.25, 1) == "7,3" and im.num_cl(-0.04, 1) == "0" and im.num_cl(1234567, 0) == "1.234.567"
    assert im.num_cl(None) == "s/i"
    assert im.pct_cl(0.767) == "76,7%"
    assert im.fecha_cl("2026-12-05") == "05-12-2026"
    assert im.fecha_cl("05/12/2026") == "05-12-2026"
    assert im._fmt_eje(2.5) == "2,5"
    # El workflow corre el día 1 a las 08:00 de Santiago → informa el mes anterior.
    assert im.mes_anterior(datetime.datetime(2027, 1, 1, 8, tzinfo=ZONA)) == "2026-12"
    assert im.mes_anterior(datetime.datetime(2026, 3, 1, 8, tzinfo=ZONA)) == "2026-02"
    assert im._semana_a_mes("PMS52-2026") == "2026-12" and im._semana_a_mes("PMS01-2027") == "2027-01"


def test_solo_lectura():
    src = open(os.path.join(os.path.dirname(__file__), "informe_mensual.py"), encoding="utf-8").read()
    for metodo in ("requests.post", "requests.put", "requests.patch", "requests.delete", ".patch(", ".put(", "smtplib", "sendmail"):
        assert metodo not in src, metodo
    assert "requests.get(" in src


def test_workflow_mensual_manual_y_artefacto():
    wf = open(os.path.join(os.path.dirname(__file__), "..", ".github", "workflows", "informe-mensual.yml"), encoding="utf-8").read()
    assert "workflow_dispatch" in wf and "upload-artifact" in wf
    assert re.search(r"cron: \"0 11 1 \* \*\"", wf) and re.search(r"cron: \"0 12 1 \* \*\"", wf)
    assert "America/Santiago" in wf and "contents: read" in wf
