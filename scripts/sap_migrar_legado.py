"""Trae a sap_ordenes_v2 las ediciones manuales de Control SAP que quedaron en
el nodo antiguo moncon_control_sap_v1 (antes del arreglo 82fc137 se guardaban
ahí, pero la vista lee sap_ordenes_v2).

Reglas (no destructivo):
- Nunca borra nada, ni en v2 ni en el nodo antiguo.
- Orden que existe en v2 (mismo N° de orden): copia sólo los campos editables
  que difieren, y sólo si la edición antigua es MÁS NUEVA que la última
  actualización de esa orden en v2.
- Orden creada a mano (tipoManual) que no existe en v2: se crea con la misma
  llave que la importación (OM_operación), sólo si se editó después de que
  empezó v2 (la actualización más antigua de v2).
Modo revisar: muestra lo que haría. Modo aplicar: lo escribe en una sola
actualización multiruta (el workflow exige respaldo de las últimas 24 h).
"""
import json
import os
import re
import sys
import time
import unicodedata

NODO_V2 = "sap_ordenes_v2"
NODO_LEGADO = "moncon_control_sap_v1"
CAMPOS_EDITABLES = [
    "estadoSAP", "tieneAdjunto", "motivoDesviacion", "reprogramado", "cerradoEnPeriodo",
    "fechaCierre", "fechaNotificacion", "tipoOrden", "tipoManual", "descripcionTrabajo",
    "semanaPlanificada", "fechaProgramada", "numeroAviso", "tagEquipo", "area",
]


def normalizar_texto_llave(raw):
    s = unicodedata.normalize("NFD", "" if raw is None else str(raw))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", s.strip()).upper()


def sanear_llave(raw):
    s = re.sub(r"[.#$\[\]/]", "-", ("" if raw is None else str(raw)).strip())
    s = re.sub(r"-+", "-", s)
    return re.sub(r"^-|-$", "", s)


def llave_sap(rec):
    om = re.sub(r"\s+", "", normalizar_texto_llave(rec.get("numeroOrden") or rec.get("om") or ""))
    op = re.sub(r"\s+", "", normalizar_texto_llave(rec.get("operacion") or rec.get("op") or "0000")) or "0000"
    return sanear_llave(f"{om}_{op}")


def _ts(v):
    try:
        return int(float(v or 0))
    except (TypeError, ValueError):
        return 0


def plan_migracion(legado, v2, ahora_ms):
    """Devuelve (rutas, informe). rutas: {ruta: valor} para un PATCH en la raíz."""
    legado = legado if isinstance(legado, dict) else {}
    v2 = v2 if isinstance(v2, dict) else {}
    por_numero = {}
    for k, o in v2.items():
        if isinstance(o, dict):
            n = str(o.get("numeroOrden") or "").strip().upper()
            if n:
                por_numero.setdefault(n, []).append((k, o))
    marcas_v2 = [max(_ts(o.get("actualizadoEn")), _ts(o.get("updatedAt"))) for o in v2.values() if isinstance(o, dict)]
    marcas_v2 = [m for m in marcas_v2 if m > 0]
    inicio_v2 = min(marcas_v2) if marcas_v2 else 0

    rutas, informe = {}, []
    for k_leg, l in legado.items():
        if not isinstance(l, dict):
            continue
        t_leg = _ts(l.get("updatedAt"))
        n = str(l.get("numeroOrden") or "").strip().upper()
        if not n or t_leg <= 0:
            continue
        coincidencias = por_numero.get(n, [])
        if coincidencias:
            for k_v2, o in coincidencias:
                t_v2 = max(_ts(o.get("actualizadoEn")), _ts(o.get("updatedAt")))
                if t_leg <= t_v2:
                    continue
                cambios = {c: l[c] for c in CAMPOS_EDITABLES if c in l and l[c] != o.get(c)}
                if not cambios:
                    continue
                for c, v in cambios.items():
                    rutas[f"{NODO_V2}/{k_v2}/{c}"] = v
                rutas[f"{NODO_V2}/{k_v2}/updatedAt"] = t_leg
                if l.get("updatedBy"):
                    rutas[f"{NODO_V2}/{k_v2}/updatedBy"] = l["updatedBy"]
                rutas[f"{NODO_V2}/{k_v2}/actualizadoEn"] = ahora_ms
                informe.append(("actualizar", n, k_v2, ", ".join(f"{c}={cambios[c]}" for c in cambios)))
        elif l.get("tipoManual") and inicio_v2 and t_leg >= inicio_v2:
            llave = llave_sap(l)
            if not llave or llave in v2:
                continue
            nuevo = dict(l)
            nuevo.update({"llave": llave, "actualizadoEn": ahora_ms, "migradoDesde": f"{NODO_LEGADO}/{k_leg}"})
            rutas[f"{NODO_V2}/{llave}"] = nuevo
            informe.append(("crear", n, llave, "orden manual"))
    return rutas, informe


def _token():
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account
    raw = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        sys.exit("::error::Falta el secreto FIREBASE_SERVICE_ACCOUNT_JSON.")
    creds = service_account.Credentials.from_service_account_info(
        json.loads(raw),
        scopes=["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/firebase.database"],
    )
    creds.refresh(Request())
    return creds.token


def main():
    import requests
    base = os.environ["FIREBASE_DB_URL"].rstrip("/")
    headers = {"Authorization": f"Bearer {_token()}"}
    modo = os.environ.get("MODO", "revisar")
    leer = lambda nodo: requests.get(f"{base}/{nodo}.json", headers=headers, timeout=120)
    r_leg, r_v2 = leer(NODO_LEGADO), leer(NODO_V2)
    r_leg.raise_for_status()
    r_v2.raise_for_status()
    leg, v2 = r_leg.json() or {}, r_v2.json() or {}
    rutas, informe = plan_migracion(leg, v2, int(time.time() * 1000))
    leg_d = [o for o in (leg.values() if isinstance(leg, dict) else []) if isinstance(o, dict)]
    v2_d = [o for o in (v2.values() if isinstance(v2, dict) else []) if isinstance(o, dict)]
    print(f"Nodo antiguo: {len(leg_d)} órdenes ({sum(1 for o in leg_d if o.get('tipoManual'))} manuales). "
          f"sap_ordenes_v2: {len(v2_d)} órdenes.")
    ult = max((_ts(o.get('updatedAt')) for o in leg_d), default=0)
    if ult:
        print("Última edición en el nodo antiguo:", time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime(ult / 1000)))

    print(f"Órdenes a actualizar: {sum(1 for i in informe if i[0] == 'actualizar')}")
    print(f"Órdenes manuales a crear: {sum(1 for i in informe if i[0] == 'crear')}")
    for accion, n, llave, detalle in informe:
        print(f"- {accion:10} OM {n:14} llave {llave:20} {detalle}")
    if modo == "revisar":
        print("\nModo revisar: no se escribió nada.")
        return
    if modo != "aplicar":
        sys.exit(f"::error::Modo desconocido: {modo}")
    if not rutas:
        print("Nada que aplicar.")
        return
    r = requests.patch(f"{base}/.json", headers=headers, data=json.dumps(rutas), timeout=120)
    r.raise_for_status()
    print(f"\nAplicado: {len(rutas)} rutas en {NODO_V2}. El nodo antiguo quedó intacto.")


if __name__ == "__main__":
    main()
