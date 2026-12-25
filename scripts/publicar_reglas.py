"""Publica firebase-rules.json en Realtime Database (cuenta de servicio).

MODO=revisar: baja las reglas publicadas y muestra qué nodos cambian. No escribe.
MODO=aplicar: guarda las publicadas en reglas_publicadas_antes.json (artefacto) y publica las del repo.
"""
import json, os, sys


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


def _sin_comentarios(texto):
    import re
    return re.sub(r"(?m)^\s*//.*$", "", texto)


def main():
    import requests
    base = os.environ["FIREBASE_DB_URL"].rstrip("/")
    url = f"{base}/.settings/rules.json"
    headers = {"Authorization": f"Bearer {_token()}"}
    modo = os.environ.get("MODO", "revisar")
    with open("firebase-rules.json", encoding="utf-8") as f:
        nuevo_txt = f.read()
    nuevo = json.loads(nuevo_txt)

    r = requests.get(url, headers=headers, timeout=60)
    r.raise_for_status()
    actual_txt = r.text
    try:
        actual = json.loads(_sin_comentarios(actual_txt))
    except ValueError:
        actual = {"rules": {}}
    a, n = actual.get("rules", {}), nuevo.get("rules", {})
    agregados = sorted(set(n) - set(a))
    quitados = sorted(set(a) - set(n))
    cambiados = sorted(k for k in set(a) & set(n) if a[k] != n[k])
    print(f"Nodos nuevos ({len(agregados)}): {', '.join(agregados) or '-'}")
    print(f"Nodos cambiados ({len(cambiados)}): {', '.join(cambiados) or '-'}")
    print(f"Nodos que desaparecerían ({len(quitados)}): {', '.join(quitados) or '-'}")
    if quitados:
        print("::warning::Hay reglas publicadas que no están en el repo; se perderían al aplicar.")

    if modo != "aplicar":
        print("Modo revisar: no se publicó nada.")
        return
    if quitados and os.environ.get("PERMITIR_QUITAR") != "si":
        sys.exit("::error::Aplicar detenido: quitaría reglas publicadas. Revisa y vuelve a correr con permitir_quitar=si.")
    with open("reglas_publicadas_antes.json", "w", encoding="utf-8") as f:
        f.write(actual_txt)
    p = requests.put(url, headers={**headers, "Content-Type": "application/json"}, data=nuevo_txt.encode("utf-8"), timeout=60)
    if p.status_code >= 300:
        sys.exit(f"::error::Firebase rechazó las reglas ({p.status_code}): {p.text[:500]}")
    print("Reglas publicadas.")


if __name__ == "__main__":
    main()
