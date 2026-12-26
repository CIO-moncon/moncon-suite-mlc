"""Pruebas del análisis nocturno (auditoría 2026-12-26 #1).

Se corre con:  cd scripts && python -m unittest test_predictivo_nocturno
Necesita numpy; no toca la red ni Firebase.
"""

import datetime
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import predictivo_nocturno as pn  # noqa: E402

DIA_MS = 86400000
AHORA = datetime.datetime(2026, 12, 26, 12, 0, tzinfo=datetime.timezone.utc)


def fecha(dias_atras: int) -> str:
    return (AHORA - datetime.timedelta(days=dias_atras)).strftime("%Y-%m-%d")


def registro(dias_atras: int, filas: list[tuple[str, str, float]]) -> dict:
    """Registro de Mediciones TAG con la sección por puntos (componente, punto, vib)."""
    return {
        "fecha": fecha(dias_atras),
        "sections": [{
            "columns": [
                {"key": "componente", "type": "text", "label": "Componente"},
                {"key": "punto", "type": "text", "label": "Punto"},
                {"key": "vib", "type": "vib", "label": "Valor global (mm/s)"},
            ],
            "rows": [{"componente": c, "punto": p, "vib": str(v).replace(".", ",")} for c, p, v in filas],
        }],
    }


class RulNocturnoTest(unittest.TestCase):
    def test_eje_en_dias_reales_y_limites_del_equipo(self):
        # 6 mediciones mensuales de 2,0 a 3,5 mm/s (+0,3 por mes); la última es de hoy.
        meds = {f"r{i}": registro(150 - 30 * i, [("Motor", "LA-H", 2.0 + 0.3 * i)]) for i in range(6)}
        activos = {"MH2704": {"descripcion": "Chancador primario"}}  # grupo 1 rígido → C/D 7,1
        res = pn.analizar_equipos(activos, {"MH2704": meds}, {}, AHORA)["MH2704"]
        # Antes: 3 "días" (en realidad 3 muestras, contra 4,5 fijo). Real: (7,1-3,5)/(0,3/30) = 360 días.
        self.assertAlmostEqual(res["rulDias"], 360, delta=8)
        self.assertEqual(res["rulUnidad"], "dias")
        self.assertEqual(res["rulLimite"], 7.1)
        self.assertTrue(res["rulTendenciaFirme"])

    def test_una_serie_por_punto_y_maximo_global_por_fecha(self):
        # Dos puntos: uno alto y estable (3,0) y otro bajo que sube. El global por fecha es 3,0 plano.
        meds = {f"r{i}": registro(40 - 10 * i, [("Motor", "LA-H", 3.0), ("Motor", "LA-V", 0.5 + 0.4 * i)]) for i in range(5)}
        res = pn.analizar_equipos({"MH2705": {"descripcion": "Bomba"}}, {"MH2705": meds}, {}, AHORA)["MH2705"]
        self.assertIsNone(res["rulDias"])  # el máximo global no sube
        puntos = {p["punto"]: p for p in res["puntos"]}
        self.assertEqual(len(puntos), 2)
        self.assertIsNotNone(puntos["[VIB] Motor LA-V (Valor global (mm/s))"]["rulDias"])

    def test_datos_insuficientes_no_dan_rul(self):
        meds = {"a": registro(20, [("Motor", "LA", 4.0)]), "b": registro(10, [("Motor", "LA", 4.4)])}
        res = pn.analizar_equipos({"MH2706": {}}, {"MH2706": meds}, {}, AHORA)["MH2706"]
        self.assertIsNone(res["rulDias"])
        self.assertEqual(res["pronostico"]["confianza"], "insuficiente")

    def test_medicion_vieja_ya_cruzada_da_cero(self):
        # Sube 0,05/día y la última (5,0) es de hace 60 días: cruzó 7,1 hace ~18 días.
        meds = {f"r{i}": registro(100 - 10 * i, [("Motor", "LA", 3.0 + 0.5 * i)]) for i in range(5)}
        res = pn.analizar_equipos({"MH2707": {"descripcion": "Chancador"}}, {"MH2707": meds}, {}, AHORA)["MH2707"]
        self.assertEqual(res["rulDias"], 0)

    def test_mtbf_sin_valor_fijo_de_30(self):
        meds = {"a": registro(5, [("Motor", "LA", 1.0)])}
        sin = pn.analizar_equipos({"MH2708": {}}, {"MH2708": meds}, {}, AHORA)["MH2708"]
        self.assertIsNone(sin["confiabilidad"]["mtbfDias"])
        det = {
            "d1": {"mh": "MH 2708", "fecha": fecha(100), "tipo": "IMPREVISTA"},
            "d2": {"mh": "MH2708", "fecha": fecha(60), "tipo": "IMPREVISTA"},
            "d3": {"mh": "MH2708", "fecha": fecha(30), "tipo": "PLANIFICADA"},
        }
        con = pn.analizar_equipos({"MH2708": {}}, {"MH2708": meds}, det, AHORA)["MH2708"]
        # 1 intervalo de 40 d + 60 d de suspensión hasta hoy → 100 d por intervalo observado.
        self.assertAlmostEqual(con["confiabilidad"]["mtbfDias"], 100.0, delta=1)
        self.assertEqual(con["confiabilidad"]["fallas"], 2)


if __name__ == "__main__":
    unittest.main()
