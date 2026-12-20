"""Revisión y limpieza de nodos raíz de la RTDB de MONCON.

Modo revisar: lista nodos raíz con su número de hijos (consultas shallow, sin
descargar contenido) y marca los que no están en firebase-rules.json.
Modo borrar: borra solo nodos de RETIRADOS. El workflow exige antes un
respaldo exitoso de las últimas 24 h.
"""
import json
import os
import sys

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

# Nodos que ningún módulo usa (revisión de código del 2026-12-20).
RETIRADOS = {"alertas_terreno", "triage_hallazgos", "control_informes_espectrales"}


def token():
    raw = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not raw:
        sys.exit("::error::Falta el secreto FIREBASE_SERVICE_ACCOUNT_JSON.")
    creds = service_account.Credentials.from_service_account_info(
        json.loads(raw),
        scopes=[
            "https://www.googleapis.com/auth/userinfo.email",
            "https://www.googleapis.com/auth/firebase.database",
        ],
    )
    creds.refresh(Request())
    return creds.token


def main():
    base = os.environ["FIREBASE_DB_URL"].rstrip("/")
    headers = {"Authorization": f"Bearer {token()}"}
    modo = os.environ.get("MODO", "revisar")

    with open("firebase-rules.json", encoding="utf-8-sig") as f:
        en_reglas = {k for k in json.load(f)["rules"] if not k.startswith(".")}

    if modo == "revisar":
        r = requests.get(f"{base}/.json", params={"shallow": "true"}, headers=headers, timeout=60)
        r.raise_for_status()
        raiz = sorted((r.json() or {}).keys())
        print(f"{'Nodo':45} {'Hijos':>8}  Estado")
        for nodo in raiz:
            h = requests.get(f"{base}/{nodo}.json", params={"shallow": "true"}, headers=headers, timeout=60)
            h.raise_for_status()
            val = h.json()
            hijos = len(val) if isinstance(val, dict) else 1
            if nodo in RETIRADOS:
                estado = "RETIRADO (se puede borrar)"
            elif nodo not in en_reglas:
                estado = "SIN REGLA (revisar a mano)"
            else:
                estado = "en uso"
            print(f"{nodo:45} {hijos:>8}  {estado}")
        sin_datos = sorted(en_reglas - set(raiz))
        if sin_datos:
            print("\nCon regla pero sin datos todavía:", ", ".join(sin_datos))
        return

    if modo == "borrar":
        pedidos = {n.strip() for n in os.environ.get("NODOS", "").split(",") if n.strip()}
        if not pedidos:
            sys.exit("::error::Indica los nodos a borrar.")
        fuera = pedidos - RETIRADOS
        if fuera:
            sys.exit(f"::error::Solo se pueden borrar nodos retirados: {', '.join(sorted(RETIRADOS))}. "
                     f"Rechazados: {', '.join(sorted(fuera))}.")
        for nodo in sorted(pedidos):
            r = requests.delete(f"{base}/{nodo}.json", headers=headers, timeout=60)
            r.raise_for_status()
            print(f"Borrado: {nodo}")
        return

    sys.exit(f"::error::Modo desconocido: {modo}")


if __name__ == "__main__":
    main()
