#!/usr/bin/env python3
"""
informe_mensual.py — Informe mensual automático de monitoreo de condición (roadmap fase 4)
-------------------------------------------------------------------------------------------
Lee en SOLO LECTURA (GET con la cuenta de servicio; este archivo no tiene
ninguna llamada de escritura y su test lo verifica) los datos del mes:
hallazgos, ciclos de medición, órdenes SAP, RUL y anomalías del análisis
nocturno, paradas y confiabilidad; y genera un PDF con la identidad del PDF
corporativo de la suite (franja oscura con el logo CPF, tarjetas de KPI,
tablas con encabezado oscuro, fechas dd-mm-aaaa y coma decimal) con gráficos
de matplotlib. Si hay historial con eventos, agrega el «Backtest RUL»
(scripts/backtest_rul.py) o lee su artefacto con --backtest-json.

No envía correos ni escribe en la RTDB. Workflow:
.github/workflows/informe-mensual.yml (manual y el día 1 a las 08:00 de
Santiago; sube el PDF como artefacto).

Uso:
  python scripts/informe_mensual.py --sintetico [--mes 2026-12] [--salida artifacts/informe-mensual]
  python scripts/informe_mensual.py --produccion [--mes 2026-12] [--backtest-json ruta]

Licencias: matplotlib (PSF/BSD), reportlab (BSD), numpy (BSD).
"""

from __future__ import annotations

import argparse
import calendar
import datetime
import io
import json
import math
import os
import re
import sys
from typing import Any
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

ZONA = ZoneInfo("America/Santiago")
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO = os.path.join(RAIZ, "assets", "logo-cpf.png")
SIN_INFO = "s/i"
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
         "octubre", "noviembre", "diciembre"]
# Paleta del PDF corporativo Tremor + ISA-101 (js/pdf-report.js → PDF_HEX).
HEX = {
    "navy": "#111827",
    "accent": "#3B82F6",
    "text": "#374151",
    "muted": "#6B7280",
    "line": "#E5E7EB",
    "soft": "#F9FAFB",
    "navySoft": "#EFF6FF",
    "critical": "#B91C1C",
    "warning": "#B45309",
    "normal": "#047857",
    "info": "#1D4ED8",
    "sky": "#D1D5DB",
}
ESTADOS_CERRADOS = {"RESUELTO", "CERRADO", "MITIGADO", "ATENDIDO", "EJECUTADO", "NORMALIZADO", "DESCARTADO"}
RUTAS = {
    "activos": "activos_criticos",
    "hallazgos": "moncon_hallazgos_v4",
    "ciclos": "ciclos_registros_v2",
    "ciclosLegacy": "moncon_ciclos_records_v3",
    "ciclosConfig": "moncon_ciclos_config_v3",
    "sap": "sap_ordenes_v2",
    "detenciones": "moncon_paradas_v1/detenciones",
    "predictivos": "resultados_predictivos_v1",
    "tagMeds": "moncon_mediciones_tag_v1",
}


# ---------------------------------------------------------------------------
# Formato chileno (mismo criterio que js/formato-cl.js)
# ---------------------------------------------------------------------------
def num_cl(v: Any, dec: int = 1, respaldo: str = SIN_INFO) -> str:
    """1234.5 → '1.234,5'; None/NaN → 's/i'. Sin ceros de relleno a la derecha."""
    if v is None or isinstance(v, bool) or v == "":
        return respaldo
    try:
        x = float(str(v).replace(",", ".")) if not isinstance(v, (int, float)) else float(v)
    except ValueError:
        return respaldo
    if not math.isfinite(x):
        return respaldo
    # Redondeo «mitad hacia arriba» como Intl.NumberFormat de js/formato-cl.js (7,25 → 7,3).
    from decimal import ROUND_HALF_UP, Decimal

    q = Decimal(repr(x)).quantize(Decimal(1).scaleb(-dec), rounding=ROUND_HALF_UP)
    s = f"{q:,.{dec}f}"
    if dec > 0:
        s = s.rstrip("0").rstrip(".")
    s = s.replace(",", "\u2009").replace(".", ",").replace("\u2009", ".")
    return "0" if s in ("-0", "") else s


def pct_cl(v: Any, dec: int = 1) -> str:
    return SIN_INFO if v is None else f"{num_cl(v * 100, dec)}%"


def fecha_cl(v: Any, respaldo: str = SIN_INFO) -> str:
    """'2026-12-05' | date | datetime → '05-12-2026'."""
    if isinstance(v, datetime.datetime):
        v = v.astimezone(ZONA).date() if v.tzinfo else v.date()
    if isinstance(v, datetime.date):
        return v.strftime("%d-%m-%Y")
    d = dia_iso(v)
    return f"{d[8:10]}-{d[5:7]}-{d[0:4]}" if d else respaldo


def dia_iso(v: Any) -> str:
    """Fecha de negocio YYYY-MM-DD desde ISO, dd-mm-aaaa o epoch ms; '' si no se entiende."""
    if v is None or v == "":
        return ""
    if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 1e11:
        return datetime.datetime.fromtimestamp(v / 1000, ZONA).strftime("%Y-%m-%d")
    s = str(v).strip()
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})", s)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    return ""


def _mh(raw: Any) -> str:
    clean = re.sub(r"[\s_]+", "", str(raw if raw is not None else "")).upper().replace("MH-", "MH")
    return clean if re.match(r"^MH\d{3,6}[A-Z]?$", clean) else ""


def _vals(x: Any) -> list[dict[str, Any]]:
    it = x.values() if isinstance(x, dict) else (x or [])
    return [v for v in it if isinstance(v, dict)]


def _sev(h: dict[str, Any]) -> str:
    s = str(h.get("criticidad") or h.get("severidad") or "").upper()
    if re.search(r"CRIT|EMERG|DETEN|A2", s):
        return "CRÍTICO"
    if re.search(r"ALTA|ALERTA|A1", s):
        return "ALERTA"
    if re.search(r"MEDIA|PRECAU|BAJA", s):
        return "PRECAUCIÓN"
    return "SIN NIVEL"


def _semana_a_mes(sem: Any) -> str:
    """'PMS49-2026' → 'YYYY-MM' del jueves de esa semana ISO (regla SAP)."""
    m = re.match(r"^PMS(\d{1,2})-(\d{4})$", str(sem or "").strip().upper())
    if not m:
        return ""
    try:
        jueves = datetime.date.fromisocalendar(int(m.group(2)), int(m.group(1)), 4)
    except ValueError:
        return ""
    return jueves.strftime("%Y-%m")


def mes_anterior(ahora: datetime.datetime | None = None) -> str:
    hoy = (ahora or datetime.datetime.now(ZONA)).astimezone(ZONA).date()
    primero = hoy.replace(day=1) - datetime.timedelta(days=1)
    return primero.strftime("%Y-%m")


# ---------------------------------------------------------------------------
# Cálculo del mes (puro, sin red)
# ---------------------------------------------------------------------------
def calcular_mes(datos: dict[str, Any], mes: str, ahora: datetime.datetime | None = None,
                 backtest: dict[str, Any] | None = None) -> dict[str, Any]:
    y, mo = (int(x) for x in mes.split("-"))
    ini = datetime.date(y, mo, 1)
    fin = datetime.date(y, mo, calendar.monthrange(y, mo)[1])
    en_mes = lambda d: bool(d) and ini.isoformat() <= d <= fin.isoformat()  # noqa: E731
    ahora = ahora or datetime.datetime.now(ZONA)
    activos = datos.get("activos") if isinstance(datos.get("activos"), dict) else {}
    area_de = {(_mh(k)): str((v or {}).get("area") or "") for k, v in activos.items() if _mh(k)}

    # Hallazgos
    hall = _vals(datos.get("hallazgos"))
    nuevos = [h for h in hall if en_mes(dia_iso(h.get("fechaDeteccion")))]
    cerrados = [h for h in hall if str(h.get("estado") or "").upper() in ESTADOS_CERRADOS
                and en_mes(dia_iso(h.get("fechaResuelto") or h.get("fechaCierre")))]
    abiertos_fin = [h for h in hall if dia_iso(h.get("fechaDeteccion")) and dia_iso(h.get("fechaDeteccion")) <= fin.isoformat()
                    and not (str(h.get("estado") or "").upper() in ESTADOS_CERRADOS
                             and dia_iso(h.get("fechaResuelto") or h.get("fechaCierre"))
                             and dia_iso(h.get("fechaResuelto") or h.get("fechaCierre")) <= fin.isoformat())]
    orden_sev = ["CRÍTICO", "ALERTA", "PRECAUCIÓN", "SIN NIVEL"]
    por_sev = {s: sum(1 for h in nuevos if _sev(h) == s) for s in orden_sev}
    cierre_dias = []
    for h in cerrados:
        a, b = dia_iso(h.get("fechaDeteccion")), dia_iso(h.get("fechaResuelto") or h.get("fechaCierre"))
        if a and b:
            cierre_dias.append((datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days)
    criticos_abiertos = sorted([h for h in abiertos_fin if _sev(h) == "CRÍTICO"], key=lambda h: dia_iso(h.get("fechaDeteccion")))

    # Ciclos de medición
    ciclos = _vals(datos.get("ciclos")) or _vals(datos.get("ciclosLegacy"))
    med_mes = []
    for c in ciclos:
        d = dia_iso(c.get("fechaIso") or c.get("fecha"))
        mh = _mh(c.get("equipo") or c.get("mh") or c.get("tag"))
        if en_mes(d) and mh:
            med_mes.append((d, mh, str(c.get("area") or area_de.get(mh, ""))))
    cfg = datos.get("ciclosConfig") if isinstance(datos.get("ciclosConfig"), dict) else {}
    equipos_ciclo = [_mh(k) for k in cfg if _mh(k)]
    ultima: dict[str, str] = {}
    for c in ciclos:
        d, mh = dia_iso(c.get("fechaIso") or c.get("fecha")), _mh(c.get("equipo") or c.get("mh") or c.get("tag"))
        if mh and d and d <= fin.isoformat() and d > ultima.get(mh, ""):
            ultima[mh] = d
    fuera = []
    for mh in equipos_ciclo:
        dias_ciclo = float((cfg.get(mh) or {}).get("cycleDays") or 30)
        u = ultima.get(mh)
        atraso = (fin - datetime.date.fromisoformat(u)).days if u else None
        if atraso is None or atraso > dias_ciclo:
            fuera.append({"mh": mh, "ultima": u, "dias": atraso, "ciclo": dias_ciclo, "area": area_de.get(mh, "")})
    fuera.sort(key=lambda x: -(x["dias"] if x["dias"] is not None else 10 ** 6))
    por_semana: dict[str, int] = {}
    for d, _, _ in med_mes:
        iy, iw, _ = datetime.date.fromisoformat(d).isocalendar()
        k = f"S{iw:02d}"
        por_semana[k] = por_semana.get(k, 0) + 1
    por_area: dict[str, int] = {}
    for _, _, a in med_mes:
        por_area[a or "Sin área"] = por_area.get(a or "Sin área", 0) + 1

    # SAP
    sap = [o for o in _vals(datos.get("sap"))
           if (_semana_a_mes(o.get("semanaPlanificada")) or dia_iso(o.get("fechaProgramada"))[:7]) == mes]
    est = {k: sum(1 for o in sap if str(o.get("estadoSAP") or "").upper() == k) for k in ("PENDIENTE", "NOTI", "CTEC")}
    reprog = sum(1 for o in sap if o.get("reprogramado") is True)
    noti_sin_adj = sum(1 for o in sap if str(o.get("estadoSAP") or "").upper() == "NOTI" and not o.get("tieneAdjunto"))
    cumplimiento = (est["NOTI"] + est["CTEC"]) / len(sap) if sap else None

    # Paradas y confiabilidad (12 meses móviles hasta fin de mes)
    det = _vals(datos.get("detenciones"))
    imp = lambda d: str(d.get("tipo") or "").strip().upper() != "PLANIFICADA"  # noqa: E731
    det_mes = [d for d in det if en_mes(dia_iso(d.get("fecha")))]
    horas = lambda d: float(_num(d.get("horas")) or 0.0)  # noqa: E731
    ini12 = (fin - datetime.timedelta(days=364)).isoformat()
    det12 = [d for d in det if imp(d) and ini12 <= dia_iso(d.get("fecha")) <= fin.isoformat() and _mh(d.get("mh"))]
    por_eq: dict[str, dict[str, Any]] = {}
    for d in det12:
        e = por_eq.setdefault(_mh(d.get("mh")), {"fallas": 0, "horas": 0.0})
        e["fallas"] += 1
        e["horas"] += horas(d)
    horas_periodo = 365 * 24.0
    confi = []
    for mh, e in por_eq.items():
        mttr = e["horas"] / e["fallas"] if e["fallas"] else None
        mtbf = (horas_periodo - e["horas"]) / e["fallas"] if e["fallas"] else None
        disp = (horas_periodo - e["horas"]) / horas_periodo
        confi.append({"mh": mh, "area": area_de.get(mh, ""), "fallas": e["fallas"], "horas": e["horas"],
                      "mtbfDias": mtbf / 24 if mtbf is not None else None, "mttrHoras": mttr, "disponibilidad": disp})
    confi.sort(key=lambda x: (-x["horas"], -x["fallas"]))
    bad_mes: dict[str, dict[str, Any]] = {}
    for d in det_mes:
        mh = _mh(d.get("mh"))
        if not mh:
            continue
        b = bad_mes.setdefault(mh, {"mh": mh, "imprevistas": 0, "planificadas": 0, "horas": 0.0, "causa": ""})
        b["imprevistas" if imp(d) else "planificadas"] += 1
        b["horas"] += horas(d)
        if imp(d) and d.get("causa") and not b["causa"]:
            b["causa"] = str(d.get("causa"))
    bad = sorted(bad_mes.values(), key=lambda x: -x["horas"])

    # RUL y anomalías (última corrida nocturna)
    pred = datos.get("predictivos") if isinstance(datos.get("predictivos"), dict) else {}
    rul = []
    anom = []
    for mh, p in pred.items():
        if not isinstance(p, dict) or not _mh(mh):
            continue
        p50 = _num(p.get("rulP50"))
        rd = _num(p.get("rulDias")) if p.get("rulUnidad") == "dias" else None
        dias = p50 if p50 is not None else rd
        if dias is not None and dias <= 90:
            rul.append({"mh": _mh(mh), "area": area_de.get(_mh(mh), ""), "p50": dias, "p10": _num(p.get("rulP10")),
                        "p90": _num(p.get("rulP90")), "prob30": _num(p.get("probZonaD30d")),
                        "superado": bool(p.get("rulSuperado")), "confianza": str(p.get("rulConfianza") or ""),
                        "corrida": dia_iso(p.get("actualizadoEn"))})
        if dia_iso(p.get("anomaliaDesde")):
            detalle = p.get("anomaliaDetalle") if isinstance(p.get("anomaliaDetalle"), dict) else {}
            vs = p.get("anomaliaVariables")
            vs = list(vs.values()) if isinstance(vs, dict) else list(vs or [])
            anom.append({"mh": _mh(mh), "area": area_de.get(_mh(mh), ""), "desde": dia_iso(p.get("anomaliaDesde")),
                         "variables": [str(v) for v in vs], "score": _num(p.get("anomaliaScore")),
                         "cruzaIso": detalle.get("cruzaIsoBC") is True})
    rul.sort(key=lambda x: x["p50"])
    anom.sort(key=lambda x: -(x["score"] or 0))
    corridas = sorted({r["corrida"] for r in rul if r["corrida"]} | {dia_iso((p or {}).get("actualizadoEn")) for p in pred.values() if isinstance(p, dict) and dia_iso((p or {}).get("actualizadoEn"))})

    return {
        "mes": mes, "inicio": ini.isoformat(), "fin": fin.isoformat(), "emitido": ahora.astimezone(ZONA),
        "hallazgos": {"nuevos": len(nuevos), "cerrados": len(cerrados), "abiertosFin": len(abiertos_fin),
                      "porSeveridad": por_sev, "diasCierreMediana": _mediana(cierre_dias),
                      "criticosAbiertos": criticos_abiertos[:12],
                      "porDia": _conteo_por_dia([dia_iso(h.get("fechaDeteccion")) for h in nuevos], ini, fin)},
        "ciclos": {"mediciones": len(med_mes), "equiposMedidos": len({m for _, m, _ in med_mes}),
                   "equiposConCiclo": len(equipos_ciclo), "fueraDeCiclo": fuera, "porSemana": por_semana, "porArea": por_area},
        "sap": {"total": len(sap), **est, "reprogramadas": reprog, "notiSinAdjunto": noti_sin_adj, "cumplimiento": cumplimiento},
        "paradas": {"total": len(det_mes), "imprevistas": sum(1 for d in det_mes if imp(d)),
                    "horas": sum(horas(d) for d in det_mes), "horasImprevistas": sum(horas(d) for d in det_mes if imp(d)),
                    "porEquipo": bad[:10]},
        "confiabilidad": confi[:10],
        "rul": rul[:15], "anomalias": anom[:15], "corridaPredictiva": corridas[-1] if corridas else "",
        "backtest": backtest,
    }


def _num(v: Any) -> float | None:
    if v is None or isinstance(v, bool) or v == "":
        return None
    try:
        f = float(str(v).replace(",", ".")) if not isinstance(v, (int, float)) else float(v)
    except ValueError:
        return None
    return f if math.isfinite(f) else None


def _mediana(xs: list[float]) -> float | None:
    if not xs:
        return None
    s = sorted(xs)
    n = len(s)
    return float(s[n // 2]) if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2.0


def _conteo_por_dia(dias: list[str], ini: datetime.date, fin: datetime.date) -> list[tuple[str, int]]:
    out = []
    d = ini
    while d <= fin:
        out.append((d.isoformat(), sum(1 for x in dias if x == d.isoformat())))
        d += datetime.timedelta(days=1)
    return out


# ---------------------------------------------------------------------------
# Gráficos (matplotlib, coma decimal y fechas dd-mm)
# ---------------------------------------------------------------------------
def _fmt_eje(x: float, _pos: Any = None) -> str:
    return num_cl(x, 1)


def _grafico(fn, ancho_cm: float = 17.0, alto_cm: float = 5.2, eje_valor: str = "y") -> io.BytesIO:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import FuncFormatter

    fig, ax = plt.subplots(figsize=(ancho_cm / 2.54, alto_cm / 2.54), dpi=200)
    fn(ax)
    # Solo el eje de valores lleva coma decimal; el otro conserva sus categorías (MH, semanas).
    (ax.yaxis if eje_valor == "y" else ax.xaxis).set_major_formatter(FuncFormatter(_fmt_eje))
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.spines["left"].set_color(HEX["line"])
    ax.spines["bottom"].set_color(HEX["line"])
    ax.tick_params(colors=HEX["muted"], labelsize=6.5)
    ax.grid(axis=eje_valor, color=HEX["line"], linewidth=0.5)
    ax.set_axisbelow(True)
    fig.tight_layout(pad=0.4)
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf


def grafico_hallazgos(r: dict[str, Any]) -> io.BytesIO:
    sev = r["hallazgos"]["porSeveridad"]
    colores = [HEX["critical"], HEX["warning"], HEX["info"], HEX["sky"]]

    def f(ax):
        ks = list(sev)
        ax.bar(ks, [sev[k] for k in ks], color=colores[: len(ks)], width=0.55)
        for i, k in enumerate(ks):
            ax.text(i, sev[k], num_cl(sev[k], 0), ha="center", va="bottom", fontsize=7, color=HEX["navy"])
        ax.set_title("Hallazgos nuevos por severidad", fontsize=8, color=HEX["navy"], loc="left")
    return _grafico(f, 8.3)


def grafico_ciclos(r: dict[str, Any]) -> io.BytesIO:
    sem = r["ciclos"]["porSemana"]

    def f(ax):
        ks = sorted(sem)
        ax.bar(ks or ["-"], [sem[k] for k in ks] or [0], color=HEX["navy"], width=0.55)
        ax.set_title("Mediciones por semana ISO", fontsize=8, color=HEX["navy"], loc="left")
    return _grafico(f, 8.3)


def grafico_paradas(r: dict[str, Any]) -> io.BytesIO:
    eq = r["paradas"]["porEquipo"][:8]

    def f(ax):
        ks = [e["mh"] for e in eq][::-1]
        vs = [e["horas"] for e in eq][::-1]
        ax.barh(ks or ["-"], vs or [0], color=HEX["warning"], height=0.55)
        ax.set_title("Horas detenidas por equipo (mes)", fontsize=8, color=HEX["navy"], loc="left")
    return _grafico(f, 17.0, 5.0, eje_valor="x")


def grafico_rul(r: dict[str, Any]) -> io.BytesIO:
    filas = r["rul"][:10]

    def f(ax):
        ks = [x["mh"] for x in filas][::-1]
        p50 = [x["p50"] for x in filas][::-1]
        lo = [max(0.0, x["p50"] - (x["p10"] if x["p10"] is not None else x["p50"])) for x in filas][::-1]
        hi = [((x["p90"] if x["p90"] is not None else x["p50"]) - x["p50"]) for x in filas][::-1]
        ax.barh(ks or ["-"], p50 or [0], xerr=[lo, hi] if filas else None, color=HEX["info"], height=0.5,
                error_kw={"ecolor": HEX["navy"], "elinewidth": 0.8, "capsize": 2})
        ax.axvline(30, color=HEX["critical"], linewidth=0.8, linestyle="--")
        ax.set_title("RUL hasta zona D: P50 con rango P10-P90 (días); línea roja = 30 días", fontsize=8, color=HEX["navy"], loc="left")
    return _grafico(f, 17.0, 5.6, eje_valor="x")


# ---------------------------------------------------------------------------
# PDF (reportlab) con la identidad del PDF corporativo
# ---------------------------------------------------------------------------
def generar_pdf(r: dict[str, Any], ruta: str, origen: str) -> str:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import (Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table,
                                    TableStyle)

    C = {k: colors.HexColor(v) for k, v in HEX.items()}
    W, H = A4
    M = 14 * mm
    y, mo = (int(x) for x in r["mes"].split("-"))
    titulo_mes = f"{MESES[mo - 1].capitalize()} {y}"
    emitido = r["emitido"]
    emitido_txt = f"{fecha_cl(emitido)} {emitido.strftime('%H:%M')}"

    st = {
        "h": ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=11, textColor=C["navy"], spaceBefore=8, spaceAfter=4),
        "p": ParagraphStyle("p", fontName="Helvetica", fontSize=8.2, textColor=C["text"], leading=11),
        "nota": ParagraphStyle("nota", fontName="Helvetica-Oblique", fontSize=7.2, textColor=C["muted"], leading=9.5),
        "kv": ParagraphStyle("kv", fontName="Helvetica-Bold", fontSize=15, textColor=C["navy"], leading=17),
        "kl": ParagraphStyle("kl", fontName="Helvetica-Bold", fontSize=6.5, textColor=C["muted"], leading=8),
        "ks": ParagraphStyle("ks", fontName="Helvetica", fontSize=6.5, textColor=C["muted"], leading=8),
        "td": ParagraphStyle("td", fontName="Helvetica", fontSize=7.2, textColor=C["text"], leading=9),
    }

    def portada(canv, doc):
        canv.saveState()
        canv.setFillColor(C["navy"])
        canv.rect(0, H - 34 * mm, W, 34 * mm, stroke=0, fill=1)
        canv.setFillColor(C["accent"])
        canv.rect(0, H - 34 * mm, 4 * mm, 34 * mm, stroke=0, fill=1)
        canv.rect(0, H - 35.2 * mm, W, 1.2 * mm, stroke=0, fill=1)
        if os.path.exists(LOGO):
            canv.setFillColor(colors.white)
            canv.roundRect(M, H - 27 * mm, 30 * mm, 20 * mm, 2 * mm, stroke=0, fill=1)
            canv.drawImage(LOGO, M + 1.5 * mm, H - 26 * mm, 27 * mm, 18 * mm, preserveAspectRatio=True, mask="auto")
        canv.setFillColor(colors.white)
        canv.setFont("Helvetica-Bold", 16)
        canv.drawString(M + 36 * mm, H - 15 * mm, "Informe mensual de monitoreo de condición")
        canv.setFont("Helvetica", 9.5)
        canv.drawString(M + 36 * mm, H - 21.5 * mm, f"{titulo_mes} · del {fecha_cl(r['inicio'])} al {fecha_cl(r['fin'])}")
        canv.setFont("Helvetica", 7.5)
        canv.setFillColor(C["sky"])
        canv.drawString(M + 36 * mm, H - 27 * mm, f"MONCON Suite · Unidad CPM · Emitido {emitido_txt} · Fuente: {origen}")
        pie(canv, doc)
        canv.restoreState()

    def pie(canv, doc):
        canv.saveState()
        canv.setStrokeColor(C["line"])
        canv.line(M, 14 * mm, W - M, 14 * mm)
        canv.setFillColor(C["accent"])
        canv.rect(W - M - 6 * mm, 13.55 * mm, 6 * mm, 0.9 * mm, stroke=0, fill=1)
        canv.setFont("Helvetica", 6.8)
        canv.setFillColor(C["muted"])
        canv.drawString(M, 10 * mm, f"Informe mensual {titulo_mes} · Emitido {emitido_txt}")
        canv.setFont("Helvetica-Bold", 7.2)
        canv.setFillColor(C["navy"])
        canv.drawRightString(W - M, 10 * mm, f"Página {doc.page} de {{TOTAL}}")
        canv.restoreState()

    def otras(canv, doc):
        canv.saveState()
        canv.setFillColor(C["navy"])
        canv.rect(0, H - 12 * mm, W, 12 * mm, stroke=0, fill=1)
        canv.setFillColor(C["accent"])
        canv.rect(0, H - 12.9 * mm, W, 0.9 * mm, stroke=0, fill=1)
        canv.setFillColor(colors.white)
        canv.setFont("Helvetica-Bold", 8.5)
        canv.drawString(M, H - 7.5 * mm, f"Informe mensual de monitoreo de condición · {titulo_mes}")
        canv.restoreState()
        pie(canv, doc)

    def kpis(items):
        celdas = [[Paragraph(lbl.upper(), st["kl"]), Paragraph(val, st["kv"]), Paragraph(sub, st["ks"])] for lbl, val, sub, _ in items]
        t = Table([[c for c in celdas]], colWidths=[(W - 2 * M) / len(items)] * len(items))
        cmds = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]
        for i, (_, _, _, tono) in enumerate(items):
            cmds += [("BACKGROUND", (i, 0), (i, 0), C["soft"]), ("LINEBEFORE", (i, 0), (i, 0), 2.2, C[tono]),
                     ("LINEAFTER", (i, 0), (i, 0), 3, colors.white)]
        t.setStyle(TableStyle(cmds))
        return t

    def tabla(headers, filas, anchos, tonos=None):
        data = [[Paragraph(f"<b>{h}</b>", ParagraphStyle("th", parent=st["td"], textColor=colors.white)) for h in headers]]
        data += [[Paragraph(str(c), st["td"]) for c in f] for f in filas]
        t = Table(data, colWidths=[a * mm for a in anchos], repeatRows=1)
        cmds = [("BACKGROUND", (0, 0), (-1, 0), C["navy"]), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LINEBELOW", (0, 0), (-1, -1), 0.4, C["line"]), ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5)]
        for i in range(1, len(data)):
            if i % 2 == 0:
                cmds.append(("BACKGROUND", (0, i), (-1, i), C["soft"]))
        for i, tono in (tonos or {}).items():
            cmds.append(("LINEBEFORE", (0, i + 1), (0, i + 1), 2.2, C[tono]))
        t.setStyle(TableStyle(cmds))
        return t

    def img(buf, ancho_cm, alto_cm):
        return Image(buf, width=ancho_cm * 10 * mm, height=alto_cm * 10 * mm)

    h, c, s, p = r["hallazgos"], r["ciclos"], r["sap"], r["paradas"]
    story: list[Any] = [Spacer(1, 26 * mm)]
    story.append(kpis([
        ("Hallazgos nuevos", num_cl(h["nuevos"], 0), f"{num_cl(h['porSeveridad']['CRÍTICO'], 0)} críticos", "critical" if h["porSeveridad"]["CRÍTICO"] else "normal"),
        ("Hallazgos cerrados", num_cl(h["cerrados"], 0), f"{num_cl(h['abiertosFin'], 0)} abiertos al cierre", "info"),
        ("Mediciones", num_cl(c["mediciones"], 0), f"{num_cl(c['equiposMedidos'], 0)} equipos · {num_cl(len(c['fueraDeCiclo']), 0)} fuera de ciclo", "warning" if c["fueraDeCiclo"] else "normal"),
        ("Cumplimiento SAP", pct_cl(s["cumplimiento"]), f"{num_cl(s['total'], 0)} OM del mes", "normal" if (s["cumplimiento"] or 0) >= 0.9 else "warning"),
        ("Paradas imprevistas", num_cl(p["imprevistas"], 0), f"{num_cl(p['horasImprevistas'], 1)} h detenidas", "critical" if p["imprevistas"] else "normal"),
    ]))
    story.append(Spacer(1, 4 * mm))

    # 1. Hallazgos
    story.append(Paragraph("1. Hallazgos", st["h"]))
    story.append(Paragraph(
        f"En {titulo_mes.lower()} se registraron {num_cl(h['nuevos'], 0)} hallazgos nuevos y se cerraron {num_cl(h['cerrados'], 0)}"
        f" (mediana de {num_cl(h['diasCierreMediana'], 1)} días entre detección y cierre). Al {fecha_cl(r['fin'])} quedaban "
        f"{num_cl(h['abiertosFin'], 0)} hallazgos abiertos.", st["p"]))
    story.append(Table([[img(grafico_hallazgos(r), 8.3, 5.2), img(grafico_ciclos(r), 8.3, 5.2)]], colWidths=[(W - 2 * M) / 2] * 2))
    if h["criticosAbiertos"]:
        story.append(KeepTogether([Paragraph("Hallazgos críticos abiertos al cierre del mes", st["nota"]), tabla(["Equipo", "Área", "Detección", "Componente", "Descripción"],
                           [[_mh(x.get("equipo") or x.get("mh") or x.get("tag")) or SIN_INFO, x.get("area") or SIN_INFO,
                             fecha_cl(x.get("fechaDeteccion")), x.get("componente") or SIN_INFO,
                             str(x.get("descripcion") or SIN_INFO)[:90]] for x in h["criticosAbiertos"]],
                           [20, 26, 20, 28, 88], {i: "critical" for i in range(len(h["criticosAbiertos"]))})]))

    # 2. Ciclos
    story.append(Paragraph("2. Ciclos de medición", st["h"]))
    story.append(Paragraph(
        f"{num_cl(c['mediciones'], 0)} mediciones en {num_cl(c['equiposMedidos'], 0)} equipos. De {num_cl(c['equiposConCiclo'], 0)} "
        f"equipos con ciclo configurado, {num_cl(len(c['fueraDeCiclo']), 0)} terminaron el mes fuera de ciclo.", st["p"]))
    if c["porArea"]:
        story.append(tabla(["Área", "Mediciones"], [[a, num_cl(n, 0)] for a, n in sorted(c["porArea"].items(), key=lambda x: -x[1])],
                           [80, 30]))
    if c["fueraDeCiclo"]:
        story.append(Spacer(1, 2 * mm))
        story.append(KeepTogether([Paragraph("Equipos fuera de ciclo al cierre (mayor atraso primero)", st["nota"]), tabla(["Equipo", "Área", "Última medición", "Días sin medir", "Ciclo (días)"],
                           [[x["mh"], x["area"] or SIN_INFO, fecha_cl(x["ultima"]), num_cl(x["dias"], 0), num_cl(x["ciclo"], 0)]
                            for x in c["fueraDeCiclo"][:12]], [24, 50, 32, 30, 28])]))

    # 3. SAP
    story.append(Paragraph("3. Órdenes SAP del mes", st["h"]))
    story.append(tabla(["OM planificadas", "NOTI", "CTEC", "Pendientes", "Reprogramadas", "NOTI sin adjunto", "Cumplimiento"],
                       [[num_cl(s["total"], 0), num_cl(s["NOTI"], 0), num_cl(s["CTEC"], 0), num_cl(s["PENDIENTE"], 0),
                         num_cl(s["reprogramadas"], 0), num_cl(s["notiSinAdjunto"], 0), pct_cl(s["cumplimiento"])]],
                       [26, 22, 22, 24, 26, 28, 26]))
    story.append(Paragraph("Cumplimiento = (NOTI + CTEC) / OM planificadas en las semanas PMS del mes (semana asignada al mes de su jueves).", st["nota"]))

    # 4. Paradas y confiabilidad
    story.append(Paragraph("4. Paradas y confiabilidad", st["h"]))
    story.append(Paragraph(
        f"{num_cl(p['total'], 0)} detenciones en el mes ({num_cl(p['imprevistas'], 0)} imprevistas), "
        f"{num_cl(p['horas'], 1)} horas en total y {num_cl(p['horasImprevistas'], 1)} horas imprevistas.", st["p"]))
    if p["porEquipo"]:
        story.append(img(grafico_paradas(r), 17.0, 5.0))
        story.append(tabla(["Equipo", "Imprevistas", "Planificadas", "Horas", "Causa principal"],
                           [[x["mh"], num_cl(x["imprevistas"], 0), num_cl(x["planificadas"], 0), num_cl(x["horas"], 1), x["causa"] or SIN_INFO]
                            for x in p["porEquipo"]], [24, 24, 24, 20, 90]))
    if r["confiabilidad"]:
        story.append(Spacer(1, 2 * mm))
        story.append(KeepTogether([Paragraph("Confiabilidad 12 meses móviles (detenciones imprevistas)", st["nota"]), tabla(["Equipo", "Área", "Fallas", "Horas", "MTBF (días)", "MTTR (h)", "Disponibilidad"],
                           [[x["mh"], x["area"] or SIN_INFO, num_cl(x["fallas"], 0), num_cl(x["horas"], 1), num_cl(x["mtbfDias"], 1),
                             num_cl(x["mttrHoras"], 1), pct_cl(x["disponibilidad"], 2)] for x in r["confiabilidad"]],
                           [22, 40, 18, 20, 26, 22, 34])]))

    # 5. RUL y comportamiento anómalo
    corrida = f" (última corrida nocturna del {fecha_cl(r['corridaPredictiva'])})" if r["corridaPredictiva"] else ""
    story.append(Paragraph(f"5. RUL y comportamiento anómalo{corrida}", st["h"]))
    if r["rul"]:
        story.append(img(grafico_rul(r), 17.0, 5.6))
        story.append(tabla(["Equipo", "Área", "P50 (días)", "Rango P10-P90", "Prob. zona D 30 d", "Confianza"],
                           [[x["mh"], x["area"] or SIN_INFO, "0 (superado)" if x["superado"] else num_cl(x["p50"], 0),
                             f"{num_cl(x['p10'], 0)} a {num_cl(x['p90'], 0) if x['p90'] is not None else 'sin tope'}",
                             pct_cl(x["prob30"], 0), x["confianza"] or SIN_INFO] for x in r["rul"]],
                           [22, 40, 22, 34, 32, 32], {i: ("critical" if x["p50"] <= 30 else "warning") for i, x in enumerate(r["rul"])}))
    else:
        story.append(Paragraph("Ningún equipo con RUL de 90 días o menos en la última corrida.", st["p"]))
    if r["anomalias"]:
        story.append(Spacer(1, 2 * mm))
        story.append(KeepTogether([Paragraph("Sensores Dynamox con comportamiento anómalo (z robusto sobre su propio historial)", st["nota"]), tabla(["Equipo", "Área", "Anómalo desde", "Variables", "Score z", "ISO"],
                           [[x["mh"], x["area"] or SIN_INFO, fecha_cl(x["desde"]), ", ".join(x["variables"]) or SIN_INFO,
                             num_cl(x["score"], 1), "sobre B/C" if x["cruzaIso"] else "sin cruzar todavía"] for x in r["anomalias"]],
                           [22, 40, 26, 40, 20, 34], {i: ("critical" if x["cruzaIso"] else "warning") for i, x in enumerate(r["anomalias"])})]))

    # 6. Backtest RUL
    bt = r.get("backtest")
    if bt and bt.get("cortes"):
        bloque = [Paragraph("6. Backtest RUL", st["h"]),
                  Paragraph("Acierto del RUL probabilístico repitiendo el cálculo en cada medición anterior a una falla o intervención conocida, "
                            "solo con lo que se sabía ese día.", st["p"]),
                  tabla(["Equipos", "Cortes", "Cobertura P10-P90", "Objetivo", "MAE P50 (días)", "Sesgo P50 (días)", "Brier 30 d"],
                        [[num_cl(bt.get("equipos"), 0), num_cl(bt.get("cortes"), 0), pct_cl(bt.get("coberturaP10P90")),
                          pct_cl(bt.get("coberturaObjetivo", 0.8), 0), num_cl(bt.get("maeP50Dias"), 1), num_cl(bt.get("sesgoP50Dias"), 1),
                          num_cl(bt.get("brierProb30d"), 3)]], [22, 22, 30, 22, 28, 28, 22])]
        pc = bt.get("porConfianza") or {}
        if pc:
            bloque.append(Spacer(1, 2 * mm))
            bloque.append(tabla(["Confianza", "Cortes", "Cobertura", "MAE P50 (días)"],
                                [[k, num_cl((pc.get(k) or {}).get("cortes"), 0), pct_cl((pc.get(k) or {}).get("cobertura")),
                                  num_cl((pc.get(k) or {}).get("maeP50", (pc.get(k) or {}).get("maeP50Dias")), 1)] for k in ("alta", "media", "baja")], [30, 25, 30, 30]))
        story.append(KeepTogether(bloque))

    story.append(Spacer(1, 4 * mm))
    story.append(Paragraph("Generado automáticamente por MONCON Suite con datos de solo lectura. s/i = sin información.", st["nota"]))

    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    doc = SimpleDocTemplate(ruta, pagesize=A4, leftMargin=M, rightMargin=M, topMargin=17 * mm, bottomMargin=18 * mm,
                            title=f"Informe mensual {titulo_mes}", author="MONCON Suite", subject="Monitoreo de condición")
    doc.build(story, onFirstPage=portada, onLaterPages=otras, canvasmaker=_canvas_con_total())
    return ruta


def _canvas_con_total():
    """Canvas que reemplaza {TOTAL} por el número de páginas (pie «Página x de y»)."""
    from reportlab.pdfgen import canvas as rl_canvas

    class ConTotal(rl_canvas.Canvas):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            self._paginas: list[dict[str, Any]] = []

        def showPage(self):
            self._paginas.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total = len(self._paginas)
            for estado in self._paginas:
                self.__dict__.update(estado)
                self._code = [c.replace("{TOTAL}", str(total)) for c in self._code]
                super().showPage()
            super().save()

    return ConTotal


# ---------------------------------------------------------------------------
# Datos sintéticos y producción (solo lectura)
# ---------------------------------------------------------------------------
def generar_sinteticos(mes: str = "2026-12", semilla: int = 11) -> dict[str, Any]:
    import random

    rnd = random.Random(semilla)
    y, mo = (int(x) for x in mes.split("-"))
    ult = calendar.monthrange(y, mo)[1]
    d = lambda dia: f"{y}-{mo:02d}-{min(max(dia, 1), ult):02d}"  # noqa: E731
    areas = ["CHANCADO", "MOLIENDA", "FLOTACIÓN", "ESPESADORES"]
    activos = {f"MH{3300 + i}": {"area": areas[i % 4], "descripcion": f"Equipo {i}"} for i in range(16)}
    hall = {}
    for i in range(22):
        mh = f"MH{3300 + rnd.randrange(16)}"
        cerrado = i % 3 == 0
        hall[f"h{i}"] = {"equipo": mh, "area": activos[mh]["area"], "severidad": rnd.choice(["CRITICA", "ALTA", "MEDIA", "MEDIA"]),
                         "estado": "RESUELTO" if cerrado else "ACTIVO", "fechaDeteccion": d(rnd.randint(1, 20)),
                         "fechaResuelto": d(rnd.randint(21, 28)) if cerrado else None, "componente": "Rodamiento LA",
                         "descripcion": "Aumento de vibración 1X con armónicos"}
    ciclos = {f"c{i}": {"equipo": f"MH{3300 + (i % 14)}", "fechaIso": d(1 + (i * 3) % ult), "area": areas[i % 4]} for i in range(40)}
    cfg = {f"MH{3300 + i}": {"cycleDays": 28} for i in range(16)}
    sem = lambda dia: "PMS%02d-%d" % (datetime.date(y, mo, min(dia, ult)).isocalendar()[1], datetime.date(y, mo, min(dia, ult)).isocalendar()[0])  # noqa: E731
    sap = {f"o{i}": {"numeroOrden": str(400100 + i), "tagEquipo": f"MH{3300 + i % 16}", "semanaPlanificada": sem(2 + (i * 5) % 24),
                     "estadoSAP": ["NOTI", "CTEC", "NOTI", "PENDIENTE"][i % 4], "reprogramado": i % 7 == 0, "tieneAdjunto": i % 5 != 0}
           for i in range(30)}
    det = {f"d{i}": {"mh": f"MH{3300 + i % 6}", "fecha": d(2 + i * 2) if i < 9 else f"{y - (1 if mo <= 6 else 0)}-{((mo + 5) % 12) + 1:02d}-10",
                     "tipo": "PLANIFICADA" if i % 4 == 0 else "IMPREVISTA", "horas": round(1.5 + (i % 5) * 2.25, 2),
                     "causa": ["Rodamiento", "Correa", "Lubricación", "Eléctrica"][i % 4]} for i in range(14)}
    emitido = f"{y}-{mo:02d}-{ult:02d}T06:00:00Z"
    pred = {}
    for i in range(10):
        mh = f"MH{3300 + i}"
        p50 = 6 + i * 9
        pred[mh] = {"mh": mh, "actualizadoEn": emitido, "rulUnidad": "dias", "rulDias": p50, "rulP10": max(0, p50 - 5),
                    "rulP50": p50, "rulP90": p50 + 12 if i % 3 else None, "probZonaD30d": round(max(0.0, 0.9 - i * 0.1), 2),
                    "rulConfianza": ["alta", "media", "baja"][i % 3], "rulSuperado": False}
    pred["MH3302"].update({"anomaliaScore": 5.37, "anomaliaDesde": d(ult - 3), "anomaliaVariables": ["rms", "temperatura"],
                           "anomaliaDetalle": {"cruzaIsoBC": False}})
    pred["MH3305"].update({"anomaliaScore": 4.1, "anomaliaDesde": d(ult - 1), "anomaliaVariables": ["rms"],
                           "anomaliaDetalle": {"cruzaIsoBC": True}})
    return {"activos": activos, "hallazgos": hall, "ciclos": ciclos, "ciclosConfig": cfg, "sap": sap,
            "detenciones": det, "predictivos": pred}


def leer_produccion() -> dict[str, Any]:
    import requests

    from predictivo_nocturno import get_rtdb_token

    db_url = os.environ.get("FIREBASE_DB_URL", "https://dashboard-vulnerabilidades-mlc-default-rtdb.firebaseio.com").rstrip("/")
    sa = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if not sa:
        raise RuntimeError("Falta secret FIREBASE_SERVICE_ACCOUNT_JSON")
    headers = {"Authorization": f"Bearer {get_rtdb_token(sa)}"}

    def leer(ruta: str) -> Any:
        resp = requests.get(f"{db_url}/{ruta}.json", headers=headers, timeout=120)
        resp.raise_for_status()
        return resp.json() or {}

    out = {k: leer(v) for k, v in RUTAS.items()}
    return out


def backtest_desde(datos: dict[str, Any], ruta_json: str | None) -> dict[str, Any] | None:
    """Artefacto del backtest si se entrega; si no, la función de scripts/backtest_rul.py."""
    if ruta_json and os.path.exists(ruta_json):
        with open(ruta_json, encoding="utf-8") as fh:
            return json.load(fh)
    if not datos.get("tagMeds"):
        return None
    try:
        from backtest_rul import backtest

        return backtest(datos.get("activos"), datos.get("tagMeds"), datos.get("detenciones"), datos.get("hallazgos"), muestras=200)
    except Exception as exc:  # el informe sale igual, sin la sección
        print(f"Aviso: backtest RUL no calculado ({exc})")
        return None


def main(argv: list[str] | None = None) -> str:
    ap = argparse.ArgumentParser(description="Informe mensual de monitoreo de condición (solo lectura)")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--sintetico", action="store_true")
    g.add_argument("--produccion", action="store_true")
    ap.add_argument("--mes", default="", help="YYYY-MM (por defecto el mes anterior en hora de Santiago)")
    ap.add_argument("--salida", default="artifacts/informe-mensual")
    ap.add_argument("--backtest-json", default="", help="backtest-rul.json del workflow Backtest RUL (opcional)")
    a = ap.parse_args(argv)
    mes = a.mes or mes_anterior()
    if not re.match(r"^\d{4}-\d{2}$", mes):
        raise SystemExit("--mes debe ser YYYY-MM")
    if a.sintetico:
        datos = generar_sinteticos(mes)
        bt = None
        if a.backtest_json:
            bt = backtest_desde(datos, a.backtest_json)
        else:
            from backtest_rul import backtest, generar_sinteticos as bt_sint

            s = bt_sint(equipos=4, ciclos=2)
            bt = backtest(s["activos"], s["tag_meds"], s["detenciones"], s["hallazgos"], muestras=100)
        origen = "datos sintéticos"
    else:
        datos = leer_produccion()
        bt = backtest_desde(datos, a.backtest_json)
        origen = "RTDB, solo lectura"
    r = calcular_mes(datos, mes, backtest=bt)
    ruta = generar_pdf(r, os.path.join(a.salida, f"informe-mensual-{mes}.pdf"), origen)
    y, mo = (int(x) for x in mes.split("-"))
    resumen = (f"Informe mensual {MESES[mo - 1]} {y}: {r['hallazgos']['nuevos']} hallazgos nuevos, "
               f"{r['ciclos']['mediciones']} mediciones, cumplimiento SAP {pct_cl(r['sap']['cumplimiento'])}, "
               f"{r['paradas']['imprevistas']} paradas imprevistas. PDF: {os.path.basename(ruta)}\n")
    print(resumen)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as fh:
            fh.write(resumen)
    return ruta


if __name__ == "__main__":
    main()
