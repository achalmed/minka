"""LA LEGISLATURA Y EL RECESO (2026-12-21, Edison: «tenemos que tener en cuenta los periodos de legislatura… las comisiones
ya no van a estar hasta marzo… configurarlo manualmente y que esté configurado automáticamente»).

Qué dice la norma:
- Reglamento del Congreso, art. 44: la primera legislatura va del 27 de julio al 15 de diciembre y la segunda, del 1 de
  marzo al 15 de junio; el presidente del Congreso puede ampliarlas con agenda fija. Art. 48: las sesiones ordinarias se
  celebran DURANTE las legislaturas. Capítulo de la Comisión Permanente: es la que funciona en el receso.
- Reglamento de la Cámara de Diputados, art. 162: las comisiones de investigación no se suspenden en el receso.

Qué hace la agenda: una serie del Pleno o de una comisión ordinaria se OMITE al leerla en los días de receso (como en la
Semana de representación): nada se borra, se ve aparte, una fecha se puede reactivar y la serie vuelve sola con la
legislatura. La Comisión Permanente, las de investigación y toda sesión suelta (una extraordinaria) no se tocan.

Las fechas salen solas del art. 44 para cualquier año; las ampliaciones conocidas están en `AMPLIACIONES` y lo que se
corrige a mano, en el ajuste «agenda_legislaturas» ({"omitir": bool, "periodos": {clave: {...}}}), que manda sobre todo.
Este archivo es puro: la base se lee en api_agenda.py."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, timedelta

from minka import agenda_reglas as ar

CLAVE_AJUSTE = "agenda_legislaturas"
NOMBRES = {1: "Primera legislatura", 2: "Segunda legislatura"}
LARGO_NOTA = 300
_CLAVE = re.compile(r"^(\d{4})-(\d{4})-([12])$")

# Las ampliaciones publicadas, por periodo. `comisiones`: ¿sesionan también las comisiones en los días ampliados? La
# convocatoria lleva agenda fija, así que lo normal es que no.
AMPLIACIONES: dict[str, dict] = {
    "2026-2027-1": {"ampliada_hasta": "2026-12-21", "comisiones": False,
                    "nota": "Ampliada solo para el Pleno de la Cámara de Diputados, por los informes de la Comisión de Ética "
                            "(Decreto de Presidencia N.° 001-2026-2027-P/CR)."},
}

_MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre",
          "diciembre")


def _en_palabras(d: date) -> str:
    return f"{d.day} de {_MESES[d.month - 1]}"


@dataclass(frozen=True)
class Periodo:
    clave: str
    desde: date
    hasta: date
    ampliada_hasta: date | None = None
    comisiones: bool = False
    nota: str = ""
    ajustado: bool = False

    @property
    def nombre(self) -> str:
        anios, n = self.clave.rsplit("-", 1)
        return f"{NOMBRES[int(n)]} {anios}"

    @property
    def fin(self) -> date:
        """El último día de la legislatura, con su ampliación."""
        return self.ampliada_hasta or self.hasta

    def fin_para(self, clase: str) -> date:
        """El último día en que sesiona esa clase: la ampliación es del Pleno, salvo que diga que también de comisiones."""
        return self.fin if clase == "pleno" or self.comisiones else self.hasta

    def datos(self) -> dict:
        return {"clave": self.clave, "nombre": self.nombre, "desde": self.desde.isoformat(), "hasta": self.hasta.isoformat(),
                "ampliada_hasta": self.ampliada_hasta.isoformat() if self.ampliada_hasta else None,
                "comisiones": self.comisiones, "nota": self.nota, "ajustado": self.ajustado}


def de_fabrica(clave: str) -> Periodo:
    """El periodo según el Reglamento y su ampliación publicada. ValueError si la clave no es de un periodo."""
    m = _CLAVE.match(clave or "")
    if not m or int(m[2]) != int(m[1]) + 1:
        raise ValueError("El periodo se escribe AAAA-AAAA-1 o AAAA-AAAA-2.")
    a, b, n = int(m[1]), int(m[2]), m[3]
    desde, hasta = (date(a, 7, 27), date(a, 12, 15)) if n == "1" else (date(b, 3, 1), date(b, 6, 15))
    x = AMPLIACIONES.get(clave, {})
    return Periodo(clave, desde, hasta, date.fromisoformat(x["ampliada_hasta"]) if x.get("ampliada_hasta") else None,
                   bool(x.get("comisiones")), x.get("nota", ""))


def con_ajuste(clave: str, datos: dict) -> Periodo:
    """El periodo con lo que se puso a mano. ValueError, en palabras, si las fechas no cuadran."""
    de_fabrica(clave)
    try:
        desde, hasta = date.fromisoformat(str(datos["desde"])[:10]), date.fromisoformat(str(datos["hasta"])[:10])
        ampliada = date.fromisoformat(str(datos["ampliada_hasta"])[:10]) if datos.get("ampliada_hasta") else None
    except (KeyError, ValueError):
        raise ValueError("Escriba las fechas de inicio y de fin.") from None
    if hasta <= desde:
        raise ValueError("El fin debe ser posterior al inicio.")
    if ampliada is not None and ampliada <= hasta:
        raise ValueError("La ampliación debe terminar después del fin de la legislatura.")
    return Periodo(clave, desde, hasta, ampliada, bool(datos.get("comisiones")), str(datos.get("nota") or "").strip()[:LARGO_NOTA],
                   ajustado=True)


def limpiar_ajuste(valor) -> dict:
    """{omitir, periodos: {clave: Periodo}}; sin guardar, se omite. Un periodo mal guardado se ignora (rige el de fábrica)."""
    v = valor if isinstance(valor, dict) else {}
    periodos: dict[str, Periodo] = {}
    for clave, datos in (v.get("periodos") if isinstance(v.get("periodos"), dict) else {}).items():
        try:
            periodos[clave] = con_ajuste(clave, datos if isinstance(datos, dict) else {})
        except ValueError:
            continue
    return {"omitir": v.get("omitir") is not False, "periodos": periodos}


def periodos(desde: date, hasta: date, ajuste: dict | None = None) -> list[Periodo]:
    """Los periodos que rodean la ventana, en orden: siempre hay uno antes y uno después, para saber cuándo se vuelve."""
    propios = (ajuste or {}).get("periodos") or {}
    claves = [f"{a}-{a + 1}-{n}" for a in range(desde.year - 2, hasta.year + 2) for n in (1, 2)]
    return sorted((propios.get(c) or de_fabrica(c) for c in claves), key=lambda p: p.desde)


def se_solapa(p: Periodo, otros: list[Periodo]) -> Periodo | None:
    """El periodo que comparte días con `p`, si lo hay."""
    return next((o for o in otros if o.clave != p.clave and p.desde <= o.fin and o.desde <= p.fin), None)


_PERMANENTE = re.compile(r"\bcomision permanente\b")
_INVESTIGA = re.compile(r"\bcomision(?: \w+)? (?:investigadora|de investigacion)\b")
_DEL_CONGRESO = re.compile(r"\b(?:pleno|comision)\b")


def clase_de(tipo: str | None, recurrencia: dict | None, titulo: str = "") -> str:
    """«pleno» o «comision» si es una serie que se detiene en el receso; '' si no: lo suelto, la Comisión Permanente, las de
    investigación y la sesión ordinaria de otro órgano (un consejo regional)."""
    if not ar.es_ordinaria(tipo, recurrencia, titulo):
        return ""
    t = ar._sin_tildes(titulo)
    if _PERMANENTE.search(t) or _INVESTIGA.search(t):
        return ""
    if tipo not in ar.TIPOS_OFICIALES and not _DEL_CONGRESO.search(t):
        return ""
    return "pleno" if tipo == "pleno" or re.search(r"\bpleno\b", t) else "comision"


def rotulo_receso(dia: date, clase: str, lista: list[Periodo]) -> str:
    """Por qué ese día no sesiona esa clase ('' si sí sesiona)."""
    if any(p.desde <= dia <= p.fin_para(clase) for p in lista):
        return ""
    if any(p.desde <= dia <= p.fin for p in lista):
        return "Legislatura ampliada solo para el Pleno"
    vuelve = next((p.desde for p in lista if p.desde > dia), None)
    return "Receso parlamentario" + (f" hasta el {_en_palabras(vuelve - timedelta(days=1))}" if vuelve else "")


def estado(dia: date, lista: list[Periodo]) -> dict:
    """Cómo está el Congreso ese día: {fase, texto, hasta, vuelve}."""
    for p in lista:
        if p.desde <= dia <= p.hasta:
            return {"fase": "legislatura", "texto": f"{p.nombre}, hasta el {_en_palabras(p.fin)}", "hasta": p.fin.isoformat()}
        if p.hasta < dia <= p.fin:
            solo = "" if p.comisiones else ", solo para el Pleno"
            return {"fase": "ampliacion", "texto": f"{p.nombre}, ampliada hasta el {_en_palabras(p.fin)}{solo}", "hasta": p.fin.isoformat()}
    vuelve = next((p.desde for p in lista if p.desde > dia), None)
    return {"fase": "receso", "texto": rotulo_receso(dia, "pleno", lista) + ". Funciona la Comisión Permanente",
            "hasta": (vuelve - timedelta(days=1)).isoformat() if vuelve else None}


def hitos(desde: date, hasta: date, lista: list[Periodo]) -> list[dict]:
    """Los días en que cambia la legislatura, como fechas cívicas del calendario ({fecha, nombre, tipo})."""
    salida: list[tuple[date, str]] = []
    for p in lista:
        n = NOMBRES[int(p.clave[-1])].lower()
        salida.append((p.desde, f"Inicio de la {n}"))
        if p.ampliada_hasta:
            salida.append((p.hasta + timedelta(days=1), "Legislatura ampliada" + ("" if p.comisiones else " (solo el Pleno)")))
        salida.append((p.fin, f"Fin de la {n}"))
        if not any(o.desde == p.fin + timedelta(days=1) for o in lista):
            salida.append((p.fin + timedelta(days=1), "Inicio del receso parlamentario"))
    return [{"fecha": d.isoformat(), "nombre": n, "tipo": "civica"} for d, n in sorted(salida) if desde <= d <= hasta]


@dataclass(frozen=True)
class Omision:
    motivo: str = ""   # «semana» | «receso» | '' (un día corriente)
    rotulo: str = ""
    omitir: bool = False


@dataclass
class Reglas:
    """Las dos reglas de las ordinarias juntas (la Semana de representación y el receso), ya leídas. Una fecha reactivada
    (`ajuste_sr`.reactivadas) sí va, sea cual sea el motivo."""
    dias_sr: dict[str, str] = field(default_factory=dict)
    ajuste_sr: dict = field(default_factory=lambda: ar.ajuste_sr(None))
    omitir_en_receso: bool = True
    periodos: list[Periodo] = field(default_factory=list)

    def de(self, evento_id: int, tipo: str | None, recurrencia: dict | None, fecha: str, titulo: str = "") -> Omision:
        semana, omitir = ar.en_semana(evento_id, tipo, recurrencia, fecha, self.dias_sr, self.ajuste_sr, titulo)
        if omitir:
            return Omision("semana", semana, True)
        clase = clase_de(tipo, recurrencia, titulo) if self.periodos else ""
        receso = rotulo_receso(date.fromisoformat(fecha), clase, self.periodos) if clase else ""
        if receso and self.omitir_en_receso and f"{evento_id}:{fecha}" not in self.ajuste_sr["reactivadas"]:
            return Omision("receso", receso, True)
        return Omision("semana", semana) if semana else Omision("receso", receso) if receso else Omision()
