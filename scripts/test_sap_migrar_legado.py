import unittest
from sap_migrar_legado import plan_migracion, llave_sap


class T(unittest.TestCase):
    def test_plan(self):
        v2 = {
            "400001_0010": {"numeroOrden": "400001", "estadoSAP": "PENDIENTE", "actualizadoEn": 1000},
            "400002_0010": {"numeroOrden": "400002", "estadoSAP": "PENDIENTE", "actualizadoEn": 5000},
        }
        legado = {
            "400001": {"numeroOrden": "400001", "estadoSAP": "CTEC", "updatedAt": 2000, "updatedBy": "FL"},
            "400002": {"numeroOrden": "400002", "estadoSAP": "CTEC", "updatedAt": 3000},
            "400003": {"numeroOrden": "400003", "tipoManual": True, "updatedAt": 4000},
            "300000": {"numeroOrden": "300000", "tipoManual": True, "updatedAt": 10},
        }
        rutas, informe = plan_migracion(legado, v2, 9999)
        self.assertEqual(rutas["sap_ordenes_v2/400001_0010/estadoSAP"], "CTEC")
        self.assertNotIn("sap_ordenes_v2/400002_0010/estadoSAP", rutas)  # v2 más nueva
        self.assertIn("sap_ordenes_v2/400003_0000", rutas)              # manual nueva
        self.assertNotIn("sap_ordenes_v2/300000_0000", rutas)           # anterior a v2
        self.assertFalse(any(v is None for v in rutas.values()))         # nunca borra
        self.assertEqual(llave_sap({"numeroOrden": " 40 00.1 "}), "4000-1_0000")


if __name__ == "__main__":
    unittest.main()
