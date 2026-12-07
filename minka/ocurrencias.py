"""Lo que vale para UNA ocurrencia de una serie (2026-11-11, Edison, tras la programación del miércoles 11/11).

Una serie (lo que se repite: la sesión de los miércoles de una comisión) se guarda como un solo evento, el evento madre,
con lo que se escribió para su primera fecha. Tres cosas de ese evento son de esa fecha y no de las demás:

- **El ordinal del título** («5ta Sesión ordinaria…», «Sexta Sesión…», «Sesión ordinaria N.° 12…»): Edison, «la
  numeración de la sesión debe ser de acuerdo a la información del documento que envía el Congreso». Solo vale para la
  fecha del documento que lo dio; las demás semanas muestran el título sin ordinal («Sesión ordinaria de la Comisión de
  Trabajo»), nunca un número arrastrado ni inventado.
- **El responsable**: «el responsable no debe estar predeterminado a nadie; por defecto vacío; solo si la secretaria o
  alguien lo puso, recién se considera; cada día se cambia manualmente». El de la madre es el de su primera fecha.
- **Los temas** (el orden del día que trae la descripción): los de la primera sesión no son los de la siguiente.

Lo que una ocurrencia tiene de suyo se guarda en `agenda_eventos.ocurrencias` ({"AAAA-MM-DD": {responsable_id, titulo,
descripcion}}; `poner`), lo ponga una persona desde la Agenda (`POST /eventos/{id}/ocurrencia`) o un documento que
anuncia esa sesión (quien lo lea llama a `poner`). Nada de lo guardado se borra: esto decide qué se MUESTRA.

- **El estado** (2026-11-24, Edison: suspender la sesión de un miércoles no suspende las demás semanas, «a menos que lo
  pida»): `estado` es solo de esa fecha; `estado_desde`, de esa fecha y las siguientes. El de la serie rige donde no hay
  ninguno (`estado_en`, `poner_estado`). Así lo pasado conserva su historia y la serie no se parte en dos.

Puro (sin base): `sin_ordinal`, `tiene_ordinal`, `temas`, `breves`, `de_la_ocurrencia`, `poner`, `estado_en`, `poner_estado`.
"""
from __future__ import annotations

import re

CAMPOS = ("responsable_id", "titulo", "descripcion")   # lo que una ocurrencia puede tener de suyo
# El estado de una fecha: los del calendario (una solicitud, «propuesto» o «descartado», lo es entera, no por fechas).
ESTADOS = ("confirmado", "suspendido", "cancelado", "realizado")
ALCANCES = ("fecha", "siguientes")
MAX_TEMAS = 4
LARGO_TEMA = 120

# --- el ordinal del título ---------------------------------------------------------------------------------------

_UNIDAD = r"(?:primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|quint[ao]|sext[ao]|s[eé]ptim[ao]|octav[ao]|noven[ao])"
_DECENA = r"(?:d[eé]cim[ao]|vig[eé]sim[ao]|trig[eé]sim[ao]|cuadrag[eé]sim[ao])"
_PALABRA = rf"(?:{_DECENA}\s*{_UNIDAD}|und[eé]cim[ao]|duod[eé]cim[ao]|{_DECENA}|{_UNIDAD})"
# «5ta», «5.ª», «5a.», «5°», «5º», «1ra», «2da», «3er», «10ma», «11va»
_CIFRA = r"(?:\d{1,3}\s*(?:\.\s*)?(?:[ªºa°o]|ta|da|ra|er|ro|do|to|va|vo|na|no|ma|mo)\.?)"
_ACTO = r"(?:sesi[oó]n|reuni[oó]n|audiencia|asamblea|jornada)"
_ANTES = re.compile(rf"(?<![\wÁÉÍÓÚÑáéíóúñ])(?:{_CIFRA}|{_PALABRA})\s+(?={_ACTO}(?![\w]))", re.IGNORECASE)
# «Sesión ordinaria N.° 12», «Sesión extraordinaria Nro. 3», «Sesión 12», «Sesión número 12»
_CALIFICA = r"(?:\s+(?:ordinaria|extraordinaria|descentralizada|solemne|conjunta|virtual|presencial|semipresencial))?"
_DESPUES = re.compile(rf"({_ACTO}{_CALIFICA})\s+(?:N\.?\s*[°º]\s*|Nro\.?\s*|N[uú]m\.?\s*|n[uú]mero\s+)?\d{{1,3}}(?![\d\-/.])(?:\s*[°º])?",
                      re.IGNORECASE)


def sin_ordinal(titulo: str) -> str:
    """El título sin el número de la sesión: «5ta Sesión ordinaria de Comisión de Educación» → «Sesión ordinaria de
    Comisión de Educación»; «Comisión de Trabajo — quinta sesión ordinaria» → «Comisión de Trabajo — sesión ordinaria»;
    «Sesión ordinaria N.° 12 de la Comisión» → «Sesión ordinaria de la Comisión». Solo el ordinal junto a «sesión»,
    «reunión», «audiencia», «asamblea» o «jornada» (la «Ley N.° 27669» o la «Primera Infancia» no se tocan); lo demás,
    tal cual. Puro."""
    t = titulo or ""
    nuevo = _DESPUES.sub(r"\1", _ANTES.sub("", t))
    nuevo = re.sub(r"\s{2,}", " ", nuevo).strip()
    if nuevo == t.strip():
        return t
    return nuevo[:1].upper() + nuevo[1:] if t[:1].isupper() or not t[:1].isalpha() else nuevo


def tiene_ordinal(titulo: str) -> bool:
    return sin_ordinal(titulo) != (titulo or "")


# --- los temas de la sesión --------------------------------------------------------------------------------------

_VINETA = re.compile(r"^\s*(?:[-•·*▪▫◦–]\s+|(?=(?:\d{1,2}(?:\.\d{1,2})+\.?|\d{1,2}[.)]|[a-z]\))\s+\S))")
_CABECERA = re.compile(r"^\s*(?:orden\s+del\s+d[ií]a|agenda|temas?(?:\s+a\s+tratar)?|puntos?(?:\s+a\s+tratar)?)\s*:\s*(.*)$",
                       re.IGNORECASE)
_NOTA = re.compile(r"^\s*(?:detectado en|rev[ií]selo|asunto:|remitente:)", re.IGNORECASE)


def _corto(texto: str, largo: int = LARGO_TEMA) -> str:
    t = re.sub(r"\s+", " ", texto).strip()
    if len(t) <= largo:
        return t
    return t[:largo].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def partes(descripcion: str) -> tuple[list[str], str]:
    """(temas, notas) de la descripción. Los TEMAS son los puntos de la agenda de la sesión, tal como vienen: las líneas
    en viñeta o numeradas («- 6.1 Presentación de…», «1. Aprobación del acta», «a) Informes») y lo que sigue a «Orden del
    día:», «Agenda:» o «Temas:»; la línea con sangría que sigue a un punto es su continuación. Cada punto, sin la viñeta y
    en una línea, hasta LARGO_TEMA con «…». Las NOTAS son el resto, tal cual («Convoca: …», «Misma hora que…»). Sin
    viñetas ni cabecera no hay temas: todo es nota. Puro."""
    puntos: list[str] = []
    notas: list[str] = []
    abierto = False   # la línea anterior fue un punto (para unir su continuación)
    en_agenda = False  # se está dentro de «Orden del día:»
    for crudo in (descripcion or "").splitlines():
        if not crudo.strip():
            abierto = en_agenda = False
            notas.append("")
            continue
        cab = _CABECERA.match(crudo) if not _NOTA.match(crudo) else None
        m = _VINETA.match(crudo) if not _NOTA.match(crudo) else None
        if cab:
            en_agenda, abierto = True, False
            if cab.group(1).strip():
                puntos.append(cab.group(1).strip())
                abierto = True
        elif m:
            puntos.append(crudo[m.end():].strip())
            abierto = True
        elif abierto and crudo[:1].isspace():
            puntos[-1] = f"{puntos[-1]} {crudo.strip()}"
        elif en_agenda:   # bajo «Orden del día:», cada renglón es un punto
            puntos.append(crudo.strip())
            abierto = True
        else:
            abierto = en_agenda = False
            notas.append(crudo.rstrip())
    return [_corto(p) for p in puntos if p.strip(" -")], "\n".join(notas).strip()


def temas(descripcion: str) -> list[str]:
    """Los puntos de la agenda de la sesión que trae la descripción (`partes`), todos. Puro."""
    return partes(descripcion)[0]


def breves(lista: list[str], maximo: int = MAX_TEMAS) -> list[str]:
    """Hasta `maximo` puntos y, si hay más, «y N más» como último renglón. Puro."""
    if len(lista) <= maximo:
        return list(lista)
    return [*lista[:maximo], f"y {len(lista) - maximo} más"]


# --- la ocurrencia -----------------------------------------------------------------------------------------------


def propias(ocurrencias: dict | None, fecha: str) -> dict:
    """Lo que la ocurrencia del `fecha` (AAAA-MM-DD) tiene de suyo, solo los CAMPOS. Puro."""
    d = (ocurrencias or {}).get(str(fecha)[:10]) or {}
    return {k: d[k] for k in CAMPOS if k in d} if isinstance(d, dict) else {}


def de_la_ocurrencia(datos: dict, fecha: str | None, inicio_serie: str | None, ocurrencias: dict | None = None) -> dict:
    """Los datos de un evento (`serializar_eventos` o «agenda.v1».evento) como se MUESTRAN para su ocurrencia del `fecha`
    (AAAA-MM-DD local), con `temas` (los breves: hasta MAX_TEMAS y «y N más») y `notas` (la descripción sin los temas).
    Un evento único, o la primera fecha de la serie (`inicio_serie`, AAAA-MM-DD local), muestra lo suyo. Las demás fechas
    de una serie: el título sin ordinal, sin responsable y sin los temas de la primera sesión (las notas de la serie,
    «Cada sábado, 8:00 a 9:00…», siguen), salvo lo que esa ocurrencia tenga de suyo (`ocurrencias`). No toca
    `responsable` (el nombre: lo pone quien llama). Puro: devuelve otro dict."""
    salida = dict(datos)
    es_serie = bool(datos.get("recurrencia"))
    suyo = propias(ocurrencias, fecha) if es_serie and fecha else {}
    lista, notas = partes(datos.get("descripcion") or "")
    if es_serie and fecha and str(fecha)[:10] != str(inicio_serie or "")[:10]:
        salida["titulo"] = sin_ordinal(datos.get("titulo") or "")
        salida["responsable_id"] = None
        lista = []
    if "descripcion" in suyo:
        lista, notas = partes(suyo["descripcion"])
    salida.update(suyo)
    if es_serie and fecha and "estado" in datos:
        salida["estado"] = estado_en(ocurrencias, fecha, datos["estado"])
    salida["temas"] = breves(lista)
    salida["notas"] = notas
    return salida


def estado_en(ocurrencias: dict | None, fecha: str, serie: str) -> str:
    """El estado de la ocurrencia del `fecha` (AAAA-MM-DD): el suyo; si no, el último puesto «desde» una fecha anterior o
    igual; si no, el de la `serie`. Una solicitud (por confirmar o descartada) lo es entera. Puro."""
    if serie not in ESTADOS:
        return serie
    dia = str(fecha)[:10]
    vigentes = {k: v for k, v in (ocurrencias or {}).items() if isinstance(v, dict)}
    propio = vigentes.get(dia, {}).get("estado")
    if propio in ESTADOS:
        return propio
    desde = [k for k, v in vigentes.items() if k <= dia and v.get("estado_desde") in ESTADOS]
    return vigentes[max(desde)]["estado_desde"] if desde else serie


def tiene_estados(ocurrencias: dict | None) -> bool:
    """¿Alguna fecha de la serie tiene un estado suyo (o desde ella)? Puro."""
    return any(isinstance(v, dict) and ("estado" in v or "estado_desde" in v) for v in (ocurrencias or {}).values())


def poner_estado(actuales: dict | None, fecha: str, estado: str, alcance: str, serie: str) -> dict:
    """Las `ocurrencias` con el `estado` de la fecha (`alcance` «fecha») o de ella y las siguientes («siguientes»: lo que
    las posteriores tenían de suyo en el estado se quita). Lo que ya daría ese estado no se guarda. Devuelve un dict
    NUEVO. Puro."""
    if estado not in ESTADOS or alcance not in ALCANCES:
        raise ValueError("Estado o alcance desconocido.")
    dia = str(fecha)[:10]
    nuevo = {k: dict(v) for k, v in (actuales or {}).items() if isinstance(v, dict)}

    def quitar(k: str, *campos: str) -> None:
        for c in campos:
            nuevo.get(k, {}).pop(c, None)
        if k in nuevo and not nuevo[k]:
            del nuevo[k]

    if alcance == "fecha":
        quitar(dia, "estado")
        if estado_en(nuevo, dia, serie) != estado:
            nuevo.setdefault(dia, {})["estado"] = estado
        return nuevo
    for k in [k for k in nuevo if k >= dia]:
        quitar(k, "estado", "estado_desde")
    if estado_en(nuevo, dia, serie) != estado:
        nuevo.setdefault(dia, {})["estado_desde"] = estado
    return nuevo


def poner(actuales: dict | None, fecha: str, cambios: dict) -> dict:
    """Las `ocurrencias` de una serie con lo de `cambios` para la del `fecha` (AAAA-MM-DD): solo los CAMPOS; un valor
    None o "" lo quita (vuelve a lo de la serie: sin responsable, el título sin ordinal). Devuelve un dict NUEVO (para que
    SQLAlchemy vea el cambio de la columna JSONB). Puro.

    Para quien agenda desde un documento (el oficio que convoca la sesión del 18/11 con su número y su orden del día):
    `e.ocurrencias = poner(e.ocurrencias, "2026-11-18", {"titulo": "7ma Sesión ordinaria…", "descripcion": "- 1. …"})`."""
    nuevo = {k: dict(v) for k, v in (actuales or {}).items() if isinstance(v, dict)}
    clave = str(fecha)[:10]
    propio = nuevo.get(clave, {})
    for k, v in cambios.items():
        if k not in CAMPOS:
            continue
        if v in (None, ""):
            propio.pop(k, None)
        else:
            propio[k] = int(v) if k == "responsable_id" else str(v)
    if propio:
        nuevo[clave] = propio
    else:
        nuevo.pop(clave, None)
    return nuevo
