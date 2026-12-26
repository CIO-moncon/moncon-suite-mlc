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
        scopes=["https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/firebase.database",
                "https://www.googleapis.com/auth/cloud-platform"],
    )
    creds.refresh(Request())
    return creds.token


def _sin_comentarios(texto):
    import re
    return re.sub(r"(?m)^\s*//.*$", "", texto)


RULES_API = "https://firebaserules.googleapis.com/v1"


def storage(headers, modo):
    """Compara y (en modo aplicar) publica storage.rules."""
    import requests
    proyecto = os.environ.get("FIREBASE_PROJECT", "")
    bucket = os.environ.get("FIREBASE_BUCKET", "")
    if not proyecto or not bucket or not os.path.exists("storage.rules"):
        print("Storage: sin proyecto/bucket o sin storage.rules; se omite.")
        return
    with open("storage.rules", encoding="utf-8") as f:
        nuevo = f.read()
    rel = f"projects/{proyecto}/releases/firebase.storage/{bucket}"
    r = requests.get(f"{RULES_API}/{rel}", headers=headers, timeout=60)
    if r.status_code == 404:
        lista = requests.get(f"{RULES_API}/projects/{proyecto}/releases", headers=headers, timeout=60)
        nombres = [x.get("name", "") for x in (lista.json().get("releases", []) if lista.ok else [])]
        print(f"Storage: releases en el proyecto ({lista.status_code}): {', '.join(n.split('/releases/')[-1] for n in nombres) or '-'}")
        b = requests.get(f"https://storage.googleapis.com/storage/v1/b/{bucket}", headers=headers, timeout=60)
        print(f"Storage: bucket {bucket} -> {b.status_code} {b.json().get('location', '') if b.ok else b.text[:200]}")
        if b.status_code == 404:
            print("::warning::Firebase Storage no está habilitado (el bucket no existe). Se omiten sus reglas.")
            return
        alt = [n for n in nombres if "firebase.storage/" in n]
        if alt:
            rel = alt[0]
            r = requests.get(f"{RULES_API}/{rel}", headers=headers, timeout=60)
    actual = ""
    if r.status_code == 200:
        rs = r.json().get("rulesetName", "")
        g = requests.get(f"{RULES_API}/{rs}", headers=headers, timeout=60)
        g.raise_for_status()
        files = g.json().get("source", {}).get("files", [])
        actual = files[0].get("content", "") if files else ""
    else:
        print(f"Storage: no se pudo leer la versión publicada ({r.status_code}).")
    norm = lambda t: "\n".join(l.rstrip() for l in t.strip().splitlines())
    if norm(actual) == norm(nuevo):
        print("Storage: reglas publicadas = repo.")
        return
    import difflib
    print("Storage: diferencias (publicadas -> repo):")
    for l in difflib.unified_diff(norm(actual).splitlines(), norm(nuevo).splitlines(), "publicadas", "repo", lineterm=""):
        print(l)
    if modo != "aplicar":
        return
    with open("storage_publicadas_antes.rules", "w", encoding="utf-8") as f:
        f.write(actual)
    c = requests.post(f"{RULES_API}/projects/{proyecto}/rulesets", headers=headers,
                      json={"source": {"files": [{"name": "storage.rules", "content": nuevo}]}}, timeout=60)
    if c.status_code >= 300:
        sys.exit(f"::error::Storage rechazó las reglas ({c.status_code}): {c.text[:800]}")
    nombre = c.json()["name"]
    u = requests.patch(f"{RULES_API}/{rel}", headers=headers,
                       json={"release": {"name": rel, "rulesetName": nombre}}, timeout=60)
    if u.status_code >= 300:
        sys.exit(f"::error::No se pudo activar el ruleset de Storage ({u.status_code}): {u.text[:800]}")
    print(f"Storage: reglas publicadas ({nombre}).")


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
        storage(headers, modo)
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
    storage(headers, modo)


if __name__ == "__main__":
    main()
