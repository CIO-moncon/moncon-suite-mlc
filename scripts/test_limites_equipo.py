"""Umbrales ISO editables por equipo (roadmap fase 4).

activos_criticos/{mh}/limitesIsoEquipo manda sobre el grupo y el soporte en
rul_compartido.py (y por lo tanto en el análisis nocturno), igual que en
js/umbrales-norma.js. Sin el campo, nada cambia.
Se corre con:  python -m pytest scripts -q
"""

import json
import os
import shutil
import subprocess
import sys
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import rul_compartido as rc  # noqa: E402
from test_predictivo_nocturno import AHORA, registro  # noqa: E402

PROPIO = {"bc": 3.0, "cd": 5.0, "autor": "Admin Prueba", "fecha": "2026-12-27T03:00:00.000Z", "activo": True}

JS_LIMITES = """
import { resolverLimitesVibracionEquipo } from './js/umbrales-norma.js';
let s = ''; process.stdin.on('data', (d) => { s += d; });
process.stdin.on('end', () => { console.log(JSON.stringify(JSON.parse(s).map((f) => resolverLimitesVibracionEquipo(f)))); });
"""


class LimitesEquipoTest(unittest.TestCase):
    def test_precedencia_sobre_grupo_y_soporte(self):
        ficha = {"descripcion": "Chancador primario", "grupoIso": "1", "soporteIso": "flexible"}
        sin = rc.resolver_limites_vibracion_equipo(ficha)
        self.assertEqual(sin["cd"], 11.0)
        self.assertNotIn("porEquipo", sin)
        con = rc.resolver_limites_vibracion_equipo({**ficha, "limitesIsoEquipo": {**PROPIO, "bc": "5", "cd": "8,5"}})
        self.assertEqual((con["ab"], con["bc"], con["cd"], con["grupo"], con["soporte"]), (3.5, 5.0, 8.5, "grupo1", "flexible"))
        self.assertTrue(con["porEquipo"])
        self.assertIn("propios del equipo", con["norma"])

    def test_sin_campo_invalido_o_retirado_no_cambia_nada(self):
        base = rc.resolver_limites_vibracion_equipo({"tipo": "Reductor planetario"})
        for raw in (None, {}, "x", [], {**PROPIO, "bc": 0}, {**PROPIO, "cd": 2}, {**PROPIO, "cd": 60},
                    {**PROPIO, "bc": True}, {**PROPIO, "activo": False}):
            self.assertEqual(rc.resolver_limites_vibracion_equipo({"tipo": "Reductor planetario", "limitesIsoEquipo": raw}), base, raw)

    def test_nocturno_usa_el_umbral_del_equipo(self):
        meds = {f"r{i}": registro(150 - 30 * i, [("Motor", "LA-H", 2.0 + 0.3 * i)]) for i in range(6)}
        import predictivo_nocturno as pn
        norma = pn.analizar_equipos({"MH2704": {"descripcion": "Chancador primario"}}, {"MH2704": meds}, {}, AHORA)["MH2704"]
        propio = pn.analizar_equipos({"MH2704": {"descripcion": "Chancador primario", "limitesIsoEquipo": PROPIO}},
                                     {"MH2704": meds}, {}, AHORA)["MH2704"]
        self.assertEqual(norma["rulLimite"], 7.1)
        self.assertEqual(propio["rulLimite"], 5.0)
        self.assertLess(propio["rulDias"], norma["rulDias"])  # (5-3,5)/(0,3/30) ≈ 150 días
        self.assertAlmostEqual(propio["rulDias"], 150, delta=8)

    @unittest.skipUnless(shutil.which("node"), "sin node")
    def test_coincide_con_js(self):
        fichas = [{}, {"descripcion": "Chancador primario"}, {"limitesIsoEquipo": PROPIO},
                  {"tipo": "Reductor", "limitesIsoEquipo": {**PROPIO, "bc": 1.2, "cd": "2,005"}},
                  {"limitesIsoEquipo": {**PROPIO, "activo": False}}, {"limitesIsoEquipo": {"bc": 6, "cd": 3}}]
        raiz = os.path.dirname(AQUI)
        r = subprocess.run(["node", "--input-type=module", "-e", JS_LIMITES], input=json.dumps(fichas),
                           capture_output=True, text=True, cwd=raiz, check=True)
        js = json.loads(r.stdout)
        for f, j in zip(fichas, js):
            self.assertEqual(rc.resolver_limites_vibracion_equipo(f), j, f)


if __name__ == "__main__":
    unittest.main()
