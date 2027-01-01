"""Lo que un documento CAMBIA en la agenda (2026-11-11, Edison: «las agendas a veces son reprogramadas, canceladas o
suspendidas en el Congreso; para ello mandan documentos, pero siempre avisan, incluso el lugar, la agenda que van a
tratar, todo; mandan actualizaciones [...] actualizar la agenda existente: no duplicar sino actualizar nada más si ya
existe, sea una agenda que se repite»).

El documento llega por la Mesa de Partes (o por el chat) con su bloque `agenda` leído por el prompt (la `actividad` de
`agenda-actividades`, versión 2: `cambio`, `fecha_anterior`, `organo`, `sesion`, `sesion_numero`, `temas`, `motivo`).
Aquí se decide, sin IA y sin adivinar, a qué actividad de la agenda se refiere y qué le cambia:

1. **Cuál es** (`coincidencias`): la del mismo órgano (el Pleno o la misma comisión, por su nombre) el día que el
   documento nombra (`fecha_anterior` si la trae: la sesión que se reprograma, suspende o cancela; si no, `inicio`), sea
   un evento único, la ocurrencia de esa fecha de una serie o la ocurrencia ya separada de su serie (`externo_id`
   `serie:<id>:<fecha>`); o la sesión de ese órgano con el MISMO NÚMERO («Quinta Sesión Ordinaria») en las semanas
   cercanas. Fuera del Pleno y las comisiones, la del mismo día con un título parecido (`tareas_reglas.parecido`).
   Con dos candidatas, la de la misma hora; si sigue habiendo más de una (o una reprogramación no dice qué fecha
   cambia), NO se elige: la persona elige (`accion: "elegir"`).
2. **Qué cambia** (`cambios_para`): reprogramación → fecha y hora (sin hora, conserva la que tenía); suspensión o
   cancelación → el estado; el lugar, si el documento lo trae y es otro; los temas (el orden del día; una ampliación de
   agenda los suma); el título, si el documento trae el número de la sesión y la actividad no lo tiene.
3. **Cómo se guarda** (`aplicar`): en un evento único, en él (sube su versión, como al editarlo en la Agenda). En una
   serie, solo esa fecha: el título y los temas en lo que la ocurrencia tiene de suyo (`ocurrencias.poner`); la fecha,
   la hora, el lugar o el estado SEPARAN la ocurrencia (una excepción en la serie y un evento único con
   `externo_id='serie:<id>:<fecha>'`, vinculado a la serie): las demás semanas no se tocan. Lo actualizado queda
   vinculado al recibido (`entrada:N`), en la bitácora y, si cambió de verdad, vuelve a publicar su aviso (como al
   editarlo); lo que el detector de fechas propuso del mismo recibido para ese día se retira (sería un duplicado).

**La respuesta a un documento nuestro** (2026-12-11, Edison: «no es solicitud, es reunión confirmada a nuestro
documento»). Cuando el recibido CONTESTA un oficio de la entidad, la actividad lleva `responde_a` («doc:N», el oficio
nuestro) y, si la entidad concede o confirma lo pedido, `confirma`. Entonces la actividad es la que ya está vinculada
a ese oficio ese día (la que el detector propuso al escribirlo, o la que alguien agendó), se llame como se llame; lo
reservado también cuenta, y sigue reservado. Y lo que estaba por confirmar queda CONFIRMADO, con su nota: se anuncia
como lo agendado (no como una solicitud) y vuelve a «por confirmar» desde el botón «Estado» de su tarjeta. Antes el
título distinto («Reunión de trabajo solicitada por el despacho…» frente a «Reunión con la UGEL…», parecido 0,34) la
daba por nueva y se duplicaba, por confirmar.

Puro: `cambio_de`, `responde_a_de`, `confirma_de`, `clave_organo`, `mismo_organo`, `numero_sesion`, `numero_de`, `titulo_de`, `coincidencias`,
`cambios_para`, `resumen_de`. Lo demás lee o escribe la base de Minka. Pruebas: tests/test_agenda_cambios.py.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

CAMBIOS = ("nueva", "reprogramacion", "suspension", "cancelacion", "cambio_lugar", "ampliacion_agenda", "actualizacion")
NOMBRE_CAMBIO = {"nueva": "Nueva", "reprogramacion": "Reprogramada", "suspension": "Suspendida", "cancelacion": "Cancelada",
                 "cambio_lugar": "Cambio de lugar", "ampliacion_agenda": "Agenda ampliada", "actualizacion": "Actualizada"}
ESTADO_DE_CAMBIO = {"suspension": "suspendido", "cancelacion": "cancelado"}
# Lo que mueve la actividad o la saca del calendario: en una serie, separa la ocurrencia de esa fecha.
SEPARAN = ("inicio", "fin", "todo_el_dia", "estado", "lugar")
PREFIJO_SERIE = "serie:"
VENTANA_NUMERO = 21      # días alrededor de la fecha en que se busca la sesión con el mismo número
VENTANA_SIN_FECHA = 14   # una reprogramación que no dice qué fecha cambia: las sesiones del órgano en estas dos semanas

_VACIAS = {"de", "del", "la", "las", "los", "el", "y", "e", "en", "para", "por", "con", "a", "al", "su", "sus",
           "ordinaria", "extraordinaria", "permanente", "especial", "bicameral", "multipartidaria", "investigadora",
           "sesion", "sesiones", "comision", "comisiones", "camara", "congreso", "republica", "diputados", "senado"}


def _sin_tildes(texto: str) -> str:
    t = unicodedata.normalize("NFD", (texto or "").lower().replace("ñ", "\0"))
    return "".join(c for c in t if unicodedata.category(c) != "Mn").replace("\0", "ñ")


def _texto(v) -> str:
    return " ".join(str(v or "").split())


# --- qué cambio trae el documento ------------------------------------------------------------------------------

_CAMBIO_POR_TEXTO = (
    ("cancelacion", re.compile(r"\b(cancel\w*|deja(?:n|r)? sin efecto|queda sin efecto|sin efecto la (?:citacion|convocatoria|sesion))\b")),
    ("suspension", re.compile(r"\b(suspend\w*|suspension|no se (?:realizara|llevara a cabo|efectuara))\b")),
    ("reprogramacion", re.compile(r"\b(reprogram\w*|posterg\w*|nueva fecha|cambio de (?:fecha|hora|horario)|se traslada para)\b")),
    ("cambio_lugar", re.compile(r"\bcambio de (?:lugar|sala|local|sede|ambiente)\b")),
    ("ampliacion_agenda", re.compile(r"\b(ampliacion de (?:la )?agenda|agenda ampliada|amplia(?:cion)? (?:de )?(?:la )?agenda|se (?:amplia|incorpora|agrega) (?:a )?(?:la )?agenda)\b")),
)


def cambio_de(act: dict) -> str:
    """El cambio que trae la actividad: el que el prompt leyó (`cambio`) o, si no lo dice, el que nombran su título o su
    motivo («Reprogramación de la Quinta Sesión…», «se suspende por ser día no laborable»); una `fecha_anterior` distinta
    de `inicio` es una reprogramación. Sin nada de eso, «nueva». Los temas y la descripción no cuentan: «la suspensión
    de la Ley…» en el orden del día no es una sesión suspendida. Puro."""
    c = _sin_tildes(_texto(act.get("cambio"))).replace(" ", "_")
    if c in CAMBIOS:
        return c
    texto = _sin_tildes(f"{_texto(act.get('cambio'))} {_texto(act.get('titulo'))} {_texto(act.get('motivo'))}")
    for nombre, regla in _CAMBIO_POR_TEXTO:
        if regla.search(texto):
            return nombre
    from minka.tareas import zona

    tz = zona()
    (antes, h_antes), (ahora, h_ahora) = _momento(act.get("fecha_anterior"), tz), _momento(act.get("inicio"), tz)
    if antes is not None and ahora is not None and (antes.date() != ahora.date() or (h_antes and h_ahora and antes != ahora)):
        return "reprogramacion"
    return "nueva"


# --- la respuesta a un documento nuestro --------------------------------------------------------------------------

def responde_a_de(act: dict) -> str:
    """El documento de la entidad que el recibido contesta, como vínculo («doc:12»), o «» si no contesta ninguno. Puro."""
    v = _texto(act.get("responde_a")).lower()
    return v if re.fullmatch(r"doc:\d{1,9}", v) else ""


def confirma_de(act: dict) -> bool:
    """¿La entidad concede o confirma la actividad que el despacho pidió? Lo dice quien leyó el recibido (`confirma`), y
    solo vale si contesta un documento nuestro y no viene a suspender ni a cancelar. Puro."""
    return bool(act.get("confirma")) and bool(responde_a_de(act)) and cambio_de(act) not in ESTADO_DE_CAMBIO


def respuesta_de_invitado(act: dict) -> str:
    """Lo que el recibido responde al invitarlo, si contesta un documento nuestro: confirma, reprograma, cancela o «»
    (respuestas.de_documento; además, lo que concede según `confirma`). Puro."""
    from minka import respuestas as rs

    if not responde_a_de(act):
        return ""
    return rs.de_documento(act.get("respuesta_tipo"), cambio_de(act)) or ("confirma" if confirma_de(act) else "")


def de_un_invitado(c: "Candidata", act: dict) -> bool:
    """¿La respuesta es de UNO de varios invitados de la actividad? Entonces queda en ese invitado: no cambia el estado,
    la fecha ni el lugar de la actividad entera (2026-12-15, Edison: «confirmar por invitado, no en general»). Puro."""
    nuestro = responde_a_de(act)
    return bool(nuestro) and len(c.invitados) > 1 and nuestro in c.invitados


def todos_confirman(c: "Candidata", act: dict) -> bool:
    """¿Con esta respuesta ya confirmaron todos los invitados? La confirmación general. Puro."""
    nuestro = responde_a_de(act)
    estados = {d: (c.respuestas.get(d) or {}).get("estado") for d in c.invitados}
    if nuestro in estados:
        estados[nuestro] = respuesta_de_invitado(act) or estados[nuestro]
    return bool(estados) and all(v in ("confirma", "va_igual") for v in estados.values())   # «vamos igual», 2026-12-16


# --- de qué órgano es: el Pleno o una comisión, por su nombre ---------------------------------------------------

def clave_organo(texto: str, tipo: str | None = None) -> str:
    """«pleno», «comision:<palabras del nombre>» o «» (no es una sesión de un órgano). «5ta Sesión ordinaria de Comisión de
    Educación, cultura y deporte» → «comision:educacion cultura deporte»; «Comisión de Justicia y DD. HH. — cuarta sesión»
    → «comision:justicia»; «AGENDA DEL PLENO» → «pleno». Un evento de tipo «pleno» es del Pleno aunque su título no lo
    diga. Puro."""
    n = _sin_tildes(texto)
    if tipo == "pleno" or re.search(r"\bpleno\b", n):
        return "pleno"
    m = re.search(r"\bcomision\b(.*)", n)
    if not m:
        return ""
    resto = re.split(r"[—–()\[\]:;|«»\"“”]| - |\bsesion\b|\breunion\b|\baudiencia\b|\bmesa\b|\bpara\b|\bsobre\b", m.group(1))[0]
    palabras = [p for p in re.findall(r"[a-zñ]+", resto) if p not in _VACIAS and len(p) > 2]
    return "comision:" + " ".join(palabras[:4]) if palabras else "comision"


def mismo_organo(a: str, b: str) -> bool:
    """¿Las dos claves son del mismo órgano? El Pleno con el Pleno; dos comisiones, si la primera palabra del nombre de
    una está en el de la otra («educacion» y «educacion cultura deporte»). Una comisión sin nombre no casa con nada (no se
    puede asegurar cuál es). Puro."""
    if not a or not b:
        return False
    if "pleno" in (a, b):
        return a == b
    pa, pb = a.partition(":")[2].split(), b.partition(":")[2].split()
    return bool(pa and pb) and (pa[0] in pb or pb[0] in pa)


def organo_de(act: dict) -> str:
    """La clave del órgano de la actividad: por su `organo`, si no por su título y si no por quién convoca. Puro."""
    for v in (act.get("organo"), act.get("titulo"), act.get("convoca")):
        k = clave_organo(_texto(v), act.get("tipo") if v is act.get("titulo") else None)
        if k:
            return k
    return "pleno" if act.get("tipo") == "pleno" else ""


# --- el número de la sesión ---------------------------------------------------------------------------------------

_UNIDADES = {"primer": 1, "segund": 2, "tercer": 3, "cuart": 4, "quint": 5, "sext": 6, "septim": 7, "setim": 7,
             "octav": 8, "noven": 9}
_DECENAS = {"decim": 10, "vigesim": 20, "trigesim": 30, "cuadragesim": 40, "quincuagesim": 50}
_RE_UNIDAD = r"(primer|segund|tercer|cuart|quint|sext|septim|setim|octav|noven)[ao]?"
_RE_DECENA = r"(decim|vigesim|trigesim|cuadragesim|quincuagesim)[ao]"
_ACTO = r"(?:sesion|reunion|audiencia)"
_RE_PALABRAS = re.compile(rf"\b(?:{_RE_DECENA}\s*)?(?:{_RE_UNIDAD})\s+{_ACTO}\b|\b(undecim|duodecim)[ao]\s+{_ACTO}\b|\b{_RE_DECENA}\s+{_ACTO}\b")
_RE_CIFRA_ANTES = re.compile(rf"(?<![\d/.-])(\d{{1,3}})\s*(?:\.\s*)?(?:[ªº°]|ta|da|ra|er|ro|do|to|va|vo|na|no|ma|mo|a|o)?\.?\s+{_ACTO}\b")
_RE_CIFRA_DESPUES = re.compile(
    rf"\b{_ACTO}(?:\s+(?:ordinaria|extraordinaria|no ordinaria|descentralizada|solemne|conjunta|virtual|presencial|semipresencial))?"
    r"\s+(?:n\.?\s*[°º]\s*|nro\.?\s*|num\.?\s*|numero\s+)(\d{1,3})(?![\d/-])")


def numero_sesion(texto: str) -> int | None:
    """El número de la sesión que nombra el texto: «Quinta Sesión Ordinaria» → 5, «Décima Segunda Sesión No Ordinaria» →
    12, «5ta Sesión», «5.ª sesión», «Sesión ordinaria N.° 12» → 12. None si no lo trae («Sesión del Pleno»). Puro."""
    n = _sin_tildes(texto)
    if not n:
        return None
    m = _RE_PALABRAS.search(n)
    if m:
        dec, uni, once, sola = m.group(1), m.group(2), m.group(3), m.group(4)
        if once:
            return 11 if once == "undecim" else 12
        if sola:
            return _DECENAS[sola]
        return (_DECENAS[dec] if dec else 0) + _UNIDADES[uni]
    m = _RE_CIFRA_ANTES.search(n) or _RE_CIFRA_DESPUES.search(n)
    if m and 0 < int(m.group(1)) < 1000:
        return int(m.group(1))
    return None


def numero_de(act: dict) -> int | None:
    """El número de la sesión que trae el documento: `sesion_numero`, o el que dicen `sesion` o el título. Puro."""
    try:
        v = int(act.get("sesion_numero") or 0)
    except (TypeError, ValueError):
        v = 0
    if 0 < v < 1000:
        return v
    return numero_sesion(_texto(act.get("sesion"))) or numero_sesion(_texto(act.get("titulo")))


_RE_PREFIJO_CAMBIO = re.compile(
    r"^\s*(?:aviso de |comunicado de )?(?:reprogramaci[oó]n|suspensi[oó]n|cancelaci[oó]n|postergaci[oó]n|actualizaci[oó]n|"
    r"cambio de (?:lugar|sala|fecha|hora|horario)|ampliaci[oó]n de (?:la )?agenda)\s+(?:de|del)\s+(?:la\s+|el\s+)?", re.I)


def titulo_de(act: dict) -> str:
    """El nombre de la actividad que trae el documento, sin el aviso del cambio: «Reprogramación de la Quinta Sesión
    Ordinaria de la Comisión de Trabajo» → «Quinta Sesión Ordinaria de la Comisión de Trabajo». Puro."""
    t = _RE_PREFIJO_CAMBIO.sub("", _texto(act.get("titulo")))
    return (t[:1].upper() + t[1:])[:300] if t else ""


# --- las candidatas -----------------------------------------------------------------------------------------------

@dataclass
class Candidata:
    """Una actividad de la agenda tal como se ve en una fecha: un evento único (`ocurrencia` None) o la ocurrencia del
    `ocurrencia` (AAAA-MM-DD local) de la serie `evento_id`. `separada`: un evento único que salió de la ocurrencia
    `ocurrencia` de la serie `serie_id`."""
    evento_id: int
    titulo: str
    tipo: str
    estado: str
    inicio: datetime
    fin: datetime | None = None
    todo_el_dia: bool = False
    lugar: str = ""
    descripcion: str = ""
    ocurrencia: str | None = None
    serie_id: int | None = None
    temas: list[str] = field(default_factory=list)
    externo_id: str = ""
    # A qué está vinculada («doc:12», «entrada:7») y si está reservada (2026-12-11: la respuesta a un documento nuestro).
    vinculos: tuple[str, ...] = ()
    privado: bool = False
    # Sus invitados (los documentos de la entidad vinculados) y lo que respondió cada uno (2026-12-15, respuestas.py): con
    # más de uno, la respuesta de uno queda en él y no confirma, cancela ni mueve la actividad entera.
    invitados: tuple[str, ...] = ()
    respuestas: dict = field(default_factory=dict)

    @property
    def clave(self) -> str:
        return f"{self.evento_id}:{self.ocurrencia}" if self.ocurrencia and self.serie_id is None else str(self.evento_id)

    @property
    def es_ocurrencia(self) -> bool:
        return self.ocurrencia is not None and self.serie_id is None

    def ficha(self, tz) -> dict:
        return {"clave": self.clave, "evento_id": self.evento_id, "ocurrencia": self.ocurrencia if self.es_ocurrencia else None,
                "titulo": self.titulo, "tipo": self.tipo, "estado": self.estado,
                "inicio": self.inicio.astimezone(tz).isoformat(), "todo_el_dia": self.todo_el_dia, "lugar": self.lugar,
                "serie": self.es_ocurrencia or self.serie_id is not None}


def _momento(valor, tz) -> tuple[datetime | None, bool]:
    """«AAAA-MM-DD HH:MM» o «AAAA-MM-DD» → (inicio con zona, ¿trae hora?). (None, False) si no se lee. Puro."""
    v = _texto(valor).replace(" ", "T")
    if not v:
        return None, False
    try:
        if "T" in v:
            d = datetime.fromisoformat(v[:19] if len(v) >= 19 else v[:16])
            return (d if d.tzinfo else d.replace(tzinfo=tz)), True
        return datetime.combine(date.fromisoformat(v[:10]), time(0), tz), False
    except ValueError:
        return None, False


def fecha_objetivo(act: dict, tz) -> tuple[date | None, str]:
    """(el día de la actividad a la que se refiere el documento, «HH:MM» o «»): el de `fecha_anterior` si la trae, si
    no el de `inicio`. Puro."""
    for clave in ("fecha_anterior", "inicio"):
        m, con_hora = _momento(act.get(clave), tz)
        if m is not None:
            local = m.astimezone(tz)
            con_hora = con_hora and not (clave == "inicio" and act.get("todo_el_dia"))
            return local.date(), (local.strftime("%H:%M") if con_hora else "")
    return None, ""


def coincidencias(candidatas: list[Candidata], act: dict, tz, excluir: str = "", hoy: date | None = None) -> tuple[str, list[Candidata]]:
    """('una', [c]) si se sabe con seguridad cuál es; ('varias', [...]) si hay que elegir; ('ninguna', []) si no está.
    Las reglas, en orden (el módulo lo explica): la vinculada al documento nuestro que el recibido contesta (`responde_a`),
    ese día; mismo órgano y mismo número de sesión; mismo órgano y mismo día (sin otro
    número); fuera de los órganos, mismo día y título parecido. Con varias, la de la misma hora. Una reprogramación que no
    dice qué fecha cambia ni el número nunca es segura. Lo descartado no cuenta, ni lo que el detector de fechas propuso
    del mismo documento (`excluir`: «entrada:N»; es su eco, y se retira). Entre las que se ofrecen para elegir una
    reprogramación, solo las de `hoy` en adelante (lo ya pasado no se reprograma). Puro."""
    from minka import tareas_reglas as reglas

    vivas = [c for c in candidatas if c.estado != "descartado" and not (excluir and c.externo_id.startswith(f"{excluir}:"))]
    dia, hora = fecha_objetivo(act, tz)
    organo, numero = organo_de(act), numero_de(act)
    cambio = cambio_de(act)

    def del_dia(c: Candidata) -> bool:
        if dia is None:
            return False
        if c.es_ocurrencia:
            return c.ocurrencia == dia.isoformat()
        # Una ocurrencia separada de su serie es la de su fecha original y la de la fecha en que quedó.
        return c.inicio.astimezone(tz).date() == dia or (c.serie_id is not None and c.ocurrencia == dia.isoformat())

    # La respuesta a un documento nuestro: la actividad vinculada a ese documento ese día ES la que se contesta, aunque
    # el recibido la nombre de otro modo (2026-12-11).
    nuestro = responde_a_de(act)
    if nuestro:
        del_documento = [c for c in vivas if nuestro in c.vinculos and del_dia(c)]
        if del_documento:
            return _desempatar(del_documento, hora, tz)
    # Lo reservado solo entra por ahí: fuera de la respuesta a su documento, no se ofrece ni se toca.
    vivas = [c for c in vivas if not c.privado]
    if organo:
        propias = [c for c in vivas if mismo_organo(organo, clave_organo(c.titulo, c.tipo))]
        if numero:
            por_numero = [c for c in propias if numero_sesion(c.titulo) == numero]
            if por_numero:
                return _desempatar(por_numero, hora, tz)
        elegibles = [c for c in propias if del_dia(c) and (not numero or numero_sesion(c.titulo) in (None, numero))]
        if cambio == "reprogramacion" and not _texto(act.get("fecha_anterior")):
            # «La sesión se reprograma para el jueves»: sin la fecha que cambia ni el número, cualquiera del órgano puede
            # ser la que se mueve (la de esta semana, la del día nuevo). Se ofrecen, nunca se elige.
            hoy = hoy or datetime.now(tz).date()
            cercanas = [c for c in propias if dia is not None and c.inicio.astimezone(tz).date() >= hoy
                        and abs((c.inicio.astimezone(tz).date() - dia).days) <= VENTANA_SIN_FECHA]
            return ("varias", _orden(cercanas, tz)) if cercanas else ("ninguna", [])
    else:
        titulo = titulo_de(act) or _texto(act.get("titulo"))
        elegibles = []
        for c in vivas:
            if not del_dia(c):
                continue
            misma_hora = bool(hora and not c.todo_el_dia and c.inicio.astimezone(tz).strftime("%H:%M") == hora)
            if reglas.parecido(titulo, c.titulo, misma_hora) >= reglas.UMBRAL_PARECIDO:
                elegibles.append(c)
    return _desempatar(elegibles, hora, tz)


def _orden(lista: list[Candidata], tz) -> list[Candidata]:
    return sorted(lista, key=lambda c: (c.inicio, c.evento_id))


def _desempatar(lista: list[Candidata], hora: str, tz) -> tuple[str, list[Candidata]]:
    unicas = list({c.clave: c for c in lista}.values())
    if len(unicas) > 1 and hora:
        misma = [c for c in unicas if not c.todo_el_dia and c.inicio.astimezone(tz).strftime("%H:%M") == hora]
        if misma:
            unicas = misma
    if len(unicas) > 1:
        activas = [c for c in unicas if c.estado not in ("cancelado",)]
        if len(activas) == 1:
            unicas = activas
    if not unicas:
        return "ninguna", []
    return ("una" if len(unicas) == 1 else "varias"), _orden(unicas, tz)


# --- qué cambia -----------------------------------------------------------------------------------------------------

def _temas(act: dict) -> list[str]:
    salida: list[str] = []
    for t in act.get("temas") or []:
        t = re.sub(r"^\s*(?:[-•·*▪]\s+|\d{1,2}[.)]\s+)", "", _texto(t))
        if t and _sin_tildes(t) not in {_sin_tildes(x) for x in salida}:
            salida.append(t)
    return salida[:60]


def cambios_para(c: Candidata, act: dict, tz) -> dict:
    """{campo: valor nuevo} de lo que el documento cambia en la candidata (solo lo que difiere): `inicio`, `fin`,
    `todo_el_dia`, `estado`, `lugar`, `titulo`, `temas` (la lista completa que debe quedar) y `nota` (la línea de la
    descripción que dice qué cambió, con el motivo). Vacío si nada cambia (la misma citación que llega dos veces). Puro."""
    cambio = cambio_de(act)
    salida: dict = {}
    if cambio in ESTADO_DE_CAMBIO:
        if c.estado != ESTADO_DE_CAMBIO[cambio]:
            salida["estado"] = ESTADO_DE_CAMBIO[cambio]
    else:
        nuevo, con_hora = _momento(act.get("inicio"), tz)
        if nuevo is not None:
            antes = c.inicio.astimezone(tz)
            if con_hora and not act.get("todo_el_dia"):
                inicio, todo = nuevo.astimezone(tz), False
            elif c.todo_el_dia:
                inicio, todo = datetime.combine(nuevo.astimezone(tz).date(), time(0), tz), True
            else:   # el documento trae solo el día: conserva la hora que tenía
                inicio, todo = datetime.combine(nuevo.astimezone(tz).date(), antes.timetz().replace(tzinfo=None), tz), False
            if inicio != antes or todo != c.todo_el_dia:
                fin_doc, fin_con_hora = _momento(act.get("fin"), tz)
                if fin_doc is not None and fin_doc > inicio and (fin_con_hora or todo):
                    # De día entero, el fin es el último día y viene sin hora (un periodo reprogramado, 2026-12-31).
                    fin = datetime.combine(fin_doc.astimezone(tz).date(), time(0), tz) if todo else fin_doc
                elif c.fin is not None and c.todo_el_dia == todo:
                    fin = inicio + (c.fin - c.inicio)
                else:
                    fin = None
                salida.update(inicio=inicio, fin=fin, todo_el_dia=todo)
            if cambio == "reprogramacion" and c.estado in ("suspendido", "cancelado"):
                salida["estado"] = "confirmado"   # la sesión suspendida que vuelve a programarse
        lugar = _texto(act.get("lugar"))[:300]
        if lugar and _sin_tildes(lugar) != _sin_tildes(c.lugar):
            salida["lugar"] = lugar
        temas = _temas(act)
        if temas:
            actuales = list(c.temas)
            if cambio == "ampliacion_agenda":
                vistos = {_sin_tildes(x) for x in actuales}
                quedan = actuales + [t for t in temas if _sin_tildes(t) not in vistos]
            else:
                quedan = temas
            if [_sin_tildes(x) for x in quedan] != [_sin_tildes(x) for x in actuales]:
                salida["temas"] = quedan
        numero = numero_de(act)
        titulo = titulo_de(act)
        if numero and titulo and numero_sesion(c.titulo) != numero and numero_sesion(titulo) == numero:
            salida["titulo"] = titulo
        if confirma_de(act) and c.estado == "propuesto":
            # La entidad concedió lo que el despacho pidió: ya no espera a nadie (2026-12-11).
            salida["estado"] = "confirmado"
            documento = _texto(act.get("documento"))
            salida["nota"] = ("Confirmada por la entidad" + (f" con {documento}" if documento else "") + ".")[:500]
    if de_un_invitado(c, act):
        # Uno de varios invitados: su respuesta queda en él (respuestas.py). La actividad solo pasa a confirmada cuando
        # todos confirmaron; nada más se toca.
        todos = todos_confirman(c, act) and c.estado == "propuesto"
        return {"estado": "confirmado", "nota": "Confirmada por todos los invitados."} if todos else {}
    if salida and cambio != "nueva":
        motivo = _texto(act.get("motivo")).rstrip(".")
        documento = _texto(act.get("documento"))
        salida["nota"] = (f"{NOMBRE_CAMBIO[cambio]}" + (f" por {documento}" if documento else "") + (f": {motivo}" if motivo else "")
                          + ".")[:500]
    return salida


def _cuando(m: datetime, todo: bool, tz) -> str:
    dias = ("lun", "mar", "mié", "jue", "vie", "sáb", "dom")
    local = m.astimezone(tz)
    return f"{dias[local.weekday()]} {local:%d/%m}" + ("" if todo else f" {local:%H:%M}")


def resumen_de(c: Candidata, cambios: dict, tz) -> list[str]:
    """Lo que cambia, en líneas cortas para la persona («Fecha: mié 11/11 15:00 → jue 12/11 10:00»). Puro."""
    lineas: list[str] = []
    if "inicio" in cambios:
        lineas.append(f"Fecha: {_cuando(c.inicio, c.todo_el_dia, tz)} → {_cuando(cambios['inicio'], cambios['todo_el_dia'], tz)}")
    if "estado" in cambios:
        from minka.agenda_reglas import ESTADOS

        lineas.append(f"Estado: {ESTADOS.get(c.estado, c.estado).lower()} → {ESTADOS.get(cambios['estado'], cambios['estado']).lower()}")
    if "lugar" in cambios:
        lineas.append(f"Lugar: {cambios['lugar']}")
    if "titulo" in cambios:
        lineas.append(f"Título: {cambios['titulo']}")
    if "temas" in cambios:
        n = len(cambios["temas"])
        lineas.append(f"Agenda: {n} tema{'s' if n != 1 else ''}")
    if cambios.get("estado") == "confirmado" and c.privado:
        lineas.append("Está reservada: no se anuncia hasta publicarla")
    return lineas


# --- la descripción con sus temas (la forma que lee `ocurrencias.partes`) -------------------------------------------

def descripcion_con(descripcion: str, cambios: dict, notas_y_temas) -> str:
    """La descripción con los temas nuevos (en viñetas, después de las notas) y la nota del cambio. Sin temas nuevos, la
    misma descripción con la nota al final (nada se reescribe). `notas_y_temas(descripcion) → (temas, notas)`."""
    base = descripcion or ""
    if "temas" in cambios:
        _, notas = notas_y_temas(base)
        partes = [notas.strip()] if notas.strip() else []
        partes.append("\n".join(f"- {t}" for t in cambios["temas"]))
        base = "\n\n".join(partes)
    if cambios.get("nota") and cambios["nota"] not in base:
        base = f"{base.rstrip()}\n\n{cambios['nota']}" if base.strip() else cambios["nota"]
    return base


# --- con la base ------------------------------------------------------------------------------------------------------


async def candidatas(sesion, act: dict) -> list[Candidata]:
    """Las actividades de la agenda que pueden ser la del documento: las del día que nombra (eventos únicos, ocurrencias
    de las series y ocurrencias separadas de una serie) y, si trae el número de la sesión, las de las semanas cercanas.
    Cada ocurrencia de una serie con lo que muestra ese día (`ocurrencias.de_la_ocurrencia`: sin el ordinal de la primera
    fecha, con su título y sus temas propios)."""
    from sqlalchemy import or_, select

    from minka import ocurrencias as oc
    from minka import tareas as svc
    from minka.api_agenda import _eventos_en, _ocurrencias
    from minka.modelos import EventoAgenda

    tz = svc.zona()
    dia, _ = fecha_objetivo(act, tz)
    if dia is None:
        return []
    radio = VENTANA_NUMERO if numero_de(act) else (VENTANA_SIN_FECHA if cambio_de(act) == "reprogramacion" else 0)
    desde = datetime.combine(dia - timedelta(days=radio), time(0), tz)
    hasta = datetime.combine(dia + timedelta(days=radio + 1), time(0), tz)
    salida: list[Candidata] = []
    for e in await _eventos_en(sesion, desde, hasta, con_solicitudes=True):
        if e.recurrencia:
            inicio_serie = e.inicio.astimezone(tz).date().isoformat()
            temas_serie, notas_serie = oc.partes(e.descripcion or "")
            for i, f in _ocurrencias(e, desde, hasta):
                fecha = i.astimezone(tz).date().isoformat()
                datos = {"titulo": e.titulo, "descripcion": e.descripcion or "", "recurrencia": e.recurrencia,
                         "responsable_id": e.responsable_id, "estado": e.estado}
                vista = oc.de_la_ocurrencia(datos, fecha, inicio_serie, getattr(e, "ocurrencias", None))
                propio = oc.propias(getattr(e, "ocurrencias", None), fecha)
                # Lo que esa fecha muestra: su descripción propia; la de la serie en su primera fecha; en las demás, las
                # notas de la serie sin los temas de la primera sesión (ocurrencias.de_la_ocurrencia).
                if "descripcion" in propio:
                    descripcion, temas = propio["descripcion"], oc.partes(propio["descripcion"])[0]
                elif fecha == inicio_serie:
                    descripcion, temas = e.descripcion or "", temas_serie
                else:
                    descripcion, temas = notas_serie, []
                salida.append(Candidata(e.id, vista["titulo"], e.tipo, vista["estado"], i, f, e.todo_el_dia, e.lugar or "",
                                        descripcion, ocurrencia=fecha, temas=temas, externo_id=e.externo_id or ""))
        else:
            salida.append(_unica(e, oc))
    # Las ocurrencias ya separadas de su serie cuya fecha original es la del documento, aunque las hayan movido.
    claves = [f"{PREFIJO_SERIE}%:{dia.isoformat()}"]
    vistas = {c.evento_id for c in salida}
    for e in (await sesion.execute(select(EventoAgenda).where(
            EventoAgenda.recurrencia.is_(None), or_(*[EventoAgenda.externo_id.like(k) for k in claves])))).scalars().all():
        if e.id not in vistas:
            salida.append(_unica(e, oc))
    nuestro = responde_a_de(act)
    if nuestro:
        # La respuesta a un documento nuestro (2026-12-11): a qué está vinculada cada una, y también lo RESERVADO de ese
        # documento ese día (`_eventos_en` no lo da: la reunión que el despacho pidió y aún no publicó es la que se contesta).
        from minka.modelos import VinculoMinka

        ids = [int(o.split(":", 1)[1]) for o in (await sesion.execute(select(VinculoMinka.origen).where(
            VinculoMinka.destino == nuestro, VinculoMinka.origen.like("evento:%")))).scalars().all()
               if o.split(":", 1)[1].isdigit()]
        vistas = {c.evento_id for c in salida}
        faltan = [i for i in dict.fromkeys(ids) if i not in vistas]
        if faltan:
            for e in (await sesion.execute(select(EventoAgenda).where(
                    EventoAgenda.id.in_(faltan), EventoAgenda.recurrencia.is_(None), EventoAgenda.privado.is_(True),
                    EventoAgenda.inicio >= desde, EventoAgenda.inicio < hasta))).scalars().all():
                salida.append(_unica(e, oc))
        del_documento = set(ids)
        for c in salida:
            if c.evento_id in del_documento:
                c.vinculos = (*c.vinculos, nuestro)
        from minka import respuestas as rs

        origenes = [f"evento:{c.evento_id}" for c in salida if c.evento_id in del_documento and not c.es_ocurrencia]
        invitados: dict[str, list[str]] = {}
        for o, d in (await sesion.execute(select(VinculoMinka.origen, VinculoMinka.destino).where(
                VinculoMinka.origen.in_(origenes), VinculoMinka.destino.like("doc:%")).order_by(VinculoMinka.id))).all():
            invitados.setdefault(o, []).append(d)
        resp = await rs.de_eventos(sesion, origenes)
        for c in salida:
            o = f"evento:{c.evento_id}"
            if o in invitados:
                c.invitados, c.respuestas = tuple(invitados[o]), resp.get(o, {})
    return salida


def _unica(e, oc) -> Candidata:
    serie, fecha = None, None
    if (e.externo_id or "").startswith(PREFIJO_SERIE):
        _, sid, f = (e.externo_id.split(":") + ["", ""])[:3]
        serie, fecha = (int(sid) if sid.isdigit() else None), (f or None)
    return Candidata(e.id, e.titulo, e.tipo, e.estado, e.inicio, e.fin, e.todo_el_dia, e.lugar or "", e.descripcion or "",
                     ocurrencia=fecha if serie else None, serie_id=serie, temas=oc.partes(e.descripcion or "")[0],
                     externo_id=e.externo_id or "", privado=bool(getattr(e, "privado", False)))


async def proponer(sesion, act: dict) -> dict:
    """Lo que el documento haría en la agenda, SIN escribir: {accion, cambio, objetivo, candidatos, cambios (líneas para la
    persona), actividad}. `accion`: «actualizar» (se sabe cuál es y algo cambia), «nada» (ya está así: solo se vincula),
    «elegir» (varias pueden ser: la persona elige), «crear» (no está: se propone como nueva) o «sin_actividad» (suspende o
    cancela algo que no está en la agenda: nada que hacer). `confirma` (2026-12-11): la entidad concede lo que el despacho
    pidió en el documento que contesta; lo que estaba por confirmar queda confirmado y lo que se cree nace confirmado."""
    from minka import tareas as svc

    tz = svc.zona()
    cambio = cambio_de(act)
    veredicto, lista = coincidencias(await candidatas(sesion, act), act, tz)
    salida = {"accion": "", "cambio": cambio, "cambio_nombre": NOMBRE_CAMBIO[cambio], "objetivo": None, "candidatos": [],
              "cambios": [], "actividad": act, "confirma": confirma_de(act)}
    if veredicto == "una":
        c = lista[0]
        cambios = cambios_para(c, act, tz)
        salida.update(accion="actualizar" if cambios else "nada", objetivo=c.ficha(tz), cambios=resumen_de(c, cambios, tz))
    elif veredicto == "varias":
        salida.update(accion="elegir", candidatos=[c.ficha(tz) for c in lista[:6]])
    else:
        salida["accion"] = "sin_actividad" if cambio in ESTADO_DE_CAMBIO else "crear"
    return salida


class Eleccion(ValueError):
    """La elección no es una de las candidatas (o ya no existe)."""


async def aplicar(sesion, act: dict, destino: str, usuario, clave: str | None = None) -> dict:
    """Aplica en la agenda lo que el documento cambia y lo vincula a `destino` («entrada:N»; vacío desde el chat, sin
    recibido). `clave`: la candidata que la
    persona eligió («<id>» o «<id>:<fecha>» de una serie); sin ella, solo si se sabe con seguridad cuál es. Devuelve
    {accion: «actualizado» | «vinculado» | «elegir» | «crear» | «sin_actividad», evento_id, cambios, propuesta}. No crea
    nada nuevo: «crear» lo hace quien llama (la Agenda de siempre, por confirmar). Hace commit si escribió."""
    from minka import tareas as svc

    tz = svc.zona()
    cambio = cambio_de(act)
    todas = await candidatas(sesion, act)
    if clave:
        elegida = next((c for c in todas if c.clave == clave), None)
        if elegida is None:
            raise Eleccion("La actividad elegida ya no está en la agenda ese día: vuelva a leer el documento.")
        lista = [elegida]
    else:
        veredicto, lista = coincidencias(todas, act, tz, excluir=destino)
        if veredicto != "una":
            propuesta = await proponer(sesion, act)
            return {"accion": propuesta["accion"], "evento_id": None, "cambios": [], "propuesta": propuesta}
    c = lista[0]
    cambios = cambios_para(c, act, tz)
    lineas = resumen_de(c, cambios, tz)
    evento_id, anunciar, propagar = await _escribir(sesion, c, cambios, act, destino, usuario, tz)
    if destino:
        await _retirar_detectados(sesion, destino, {c.inicio.astimezone(tz).date(),
                                                    (cambios.get("inicio") or c.inicio).astimezone(tz).date()},
                                  conservar={c.evento_id, evento_id})
    from minka import eventos as salida

    if cambios:
        donde = f"evento {c.evento_id}" + (f", sesión del {c.ocurrencia}" if c.es_ocurrencia else "")
        salida.bitacora(sesion, getattr(usuario, "id", None), "agenda",
                        f"{NOMBRE_CAMBIO[cambio]} ({donde}) por {destino or 'un bloque pegado en el chat'}: " + "; ".join(lineas))
    await sesion.commit()
    for entidad in propagar:
        await svc.propagar(entidad)
    return {"accion": "actualizado" if cambios else "vinculado", "evento_id": evento_id, "cambios": lineas,
            "anunciado": anunciar}


async def _escribir(sesion, c: Candidata, cambios: dict, act: dict, destino: str, usuario, tz) -> tuple[int, bool, list[str]]:
    """Escribe los cambios: en el evento único, en lo propio de la ocurrencia o separándola. → (id del evento que queda
    vinculado, ¿se anunció como nuevo?, entidades cuyo aviso se pone al día después del commit). Sin commit."""
    from minka import ocurrencias as oc
    from minka import tareas as svc
    from minka.modelos import EventoAgenda

    quien = getattr(usuario, "id", None)
    e = await sesion.get(EventoAgenda, c.evento_id, with_for_update=True)
    if e is None:
        raise Eleccion("La actividad ya no existe.")
    if not c.es_ocurrencia:
        emitido = None
        confirmada = False
        estado_invitado = respuesta_de_invitado(act)
        if estado_invitado and responde_a_de(act) in c.invitados:
            # Lo que respondió ese invitado, en su vínculo, con el recibido como fuente (respuestas.py): lo que puso una
            # persona no se pisa.
            from minka import respuestas as rs

            await rs.poner(sesion, e.id, responde_a_de(act), rs.normalizar(estado_invitado, "documento", datetime.now(tz).date().isoformat()),
                           origen="documento", por=quien, entrada=destino)
        if cambios:
            from minka import agenda_reglas as ar

            estado_antes, inicio_antes = e.estado, e.inicio
            _poner(e, cambios, oc.partes)
            e.version = (e.version or 1) + 1
            e.actualizado_por = quien
            # Confirmar lo que estaba por confirmar (2026-12-11: la entidad concedió lo que el despacho pidió) es el mismo
            # hecho que confirmarlo desde su ficha: lo cuenta `evento.creado`, con la fecha que quedó.
            confirmada = not ar.en_calendario(estado_antes) and ar.en_calendario(e.estado)
            # Lo que el documento movió o canceló es el mismo hecho que desde la ficha (2026-11-24): el chat deja solo el
            # aviso reprogramado.
            emitido = svc.emitir_cambio_evento(sesion, e, estado_antes, None if confirmada else inicio_antes, usuario)
        await _vincular(sesion, e, destino, usuario, anunciar=not confirmada)
        if confirmada:
            # Después de vincular el recibido: «Atendidos · Agendados» lo cuenta con él (`anunciar_recibidos`).
            await svc.anunciar_evento(sesion, e, usuario, clave=f"evento:{e.id}:creado:v{e.version}")
        return e.id, confirmada, [f"evento:{e.id}"] if cambios and emitido not in svc.LOS_PONE_AL_DIA_EL_ANFITRION else []
    # Una ocurrencia de una serie: lo que no la mueve, en lo suyo; lo que la mueve, la separa. El lugar va en lo suyo si
    # `ocurrencias` lo guarda (hoy guarda responsable, título y descripción).
    separan = {k for k in SEPARAN if not (k == "lugar" and "lugar" in oc.CAMPOS)}
    if not (set(cambios) & separan):
        if cambios:
            propio = oc.propias(getattr(e, "ocurrencias", None), c.ocurrencia)
            nuevos = {k: cambios[k] for k in ("titulo", "lugar") if k in cambios}
            if "temas" in cambios or cambios.get("nota"):
                nuevos["descripcion"] = descripcion_con(propio.get("descripcion", c.descripcion), cambios, oc.partes)
            e.ocurrencias = oc.poner(getattr(e, "ocurrencias", None), c.ocurrencia, nuevos)
            e.version = (e.version or 1) + 1
            e.actualizado_por = quien
        # Un documento que anuncia la sesión de una fecha omitida (receso, Semana de representación) dice que sí la hay.
        from minka.api_agenda import sesion_anunciada

        await sesion_anunciada(sesion, e, c.ocurrencia)
        await _vincular(sesion, e, destino, usuario)
        return e.id, False, [f"evento:{e.id}"] if cambios else []
    nuevo = await _separar(sesion, e, c, tz, quien)
    _poner(nuevo, cambios, oc.partes)
    await sesion.flush()
    await svc.poner_vinculos(sesion, f"evento:{nuevo.id}", [destino, f"evento:{e.id}"], quien)
    # Es otra actividad en el calendario (la sesión de esa fecha, ya con su cambio): se anuncia como al agendarla; lo
    # suspendido o cancelado no se cuenta como «Agendado», y el aviso de la serie se pone al día.
    await svc.anunciar_evento(sesion, nuevo, usuario)
    return nuevo.id, True, [f"evento:{e.id}"]


def _poner(e, cambios: dict, partes) -> None:
    if "inicio" in cambios:
        if cambios["inicio"] != e.inicio:
            e.recordatorio_avisado_en, e.recordatorios_avisados = None, []
        e.inicio, e.fin, e.todo_el_dia = cambios["inicio"], cambios["fin"], cambios["todo_el_dia"]
    for campo in ("estado", "lugar", "titulo"):
        if campo in cambios:
            setattr(e, campo, cambios[campo])
    if "temas" in cambios or cambios.get("nota"):
        e.descripcion = descripcion_con(e.descripcion or "", cambios, partes)


async def _separar(sesion, serie, c: Candidata, tz, quien: int | None):
    """La ocurrencia `c.ocurrencia` de la serie, como evento único (con lo que mostraba ese día, sus participantes y sus
    recordatorios), y la fecha como excepción de la serie (lo suyo de esa fecha pasa al evento). Sin commit."""
    from sqlalchemy import select

    from minka import ocurrencias as oc
    from minka.modelos import EventoAgenda, EventoParticipante

    propio = oc.propias(getattr(serie, "ocurrencias", None), c.ocurrencia)
    nuevo = EventoAgenda(
        titulo=c.titulo[:300], descripcion=c.descripcion, tipo=serie.tipo, estado=c.estado or serie.estado, inicio=c.inicio, fin=c.fin,
        todo_el_dia=serie.todo_el_dia, lugar=serie.lugar or "", modalidad=serie.modalidad, enlace=serie.enlace or "",
        recurrencia=None, excepciones=[], responsable_id=propio.get("responsable_id"),
        origen=serie.origen if serie.origen != "detectado" else "qillqa", externo_id=f"{PREFIJO_SERIE}{serie.id}:{c.ocurrencia}",
        recordatorio_minutos=serie.recordatorio_minutos, recordatorios=serie.recordatorios, recordatorios_avisados=[],
        creado_por=quien, actualizado_por=quien)
    sesion.add(nuevo)
    await sesion.flush()
    for p in (await sesion.execute(select(EventoParticipante).where(EventoParticipante.evento_id == serie.id))).scalars().all():
        sesion.add(EventoParticipante(evento_id=nuevo.id, usuario_id=p.usuario_id, persona_id=p.persona_id, nombre=p.nombre,
                                      rol=p.rol, confirmado=False))
    serie.excepciones = sorted(set(serie.excepciones or []) | {c.ocurrencia})
    if propio:
        serie.ocurrencias = oc.poner(serie.ocurrencias, c.ocurrencia, {k: None for k in oc.CAMPOS})
    serie.version = (serie.version or 1) + 1
    serie.actualizado_por = quien
    return nuevo


async def _vincular(sesion, e, destino: str, usuario, anunciar: bool = True) -> None:
    """El recibido, vinculado al evento sin quitar lo demás; si pedía agendar, «Atendidos · Agendados» lo cuenta (como al
    vincularlo a mano). `anunciar=False`: lo cuenta quien llama (al confirmar la actividad, con todos sus recibidos)."""
    from minka import tareas as svc

    origen = f"evento:{e.id}"
    actuales = (await svc.vinculos_de(sesion, [origen])).get(origen, [])
    if not destino or destino in actuales:
        return
    await svc.poner_vinculos(sesion, origen, [*actuales, destino], getattr(usuario, "id", None))
    if anunciar:
        await svc.anunciar_recibidos(sesion, e, usuario, [destino], solo_para_agendar=True)


async def _retirar_detectados(sesion, destino: str, dias: set[date], conservar: set[int]) -> int:
    """Lo que el detector de fechas propuso del MISMO recibido para esos días y nadie tocó: es la misma actividad, ya
    actualizada; se retira (agenda_detectada._retirar). → cuántos."""
    from minka import agenda_detectada as ad

    n = 0
    for e in await ad._vinculados(sesion, destino):
        if e.id not in conservar and ad.origen_de(e.externo_id) == destino and not ad._tocado(e) \
                and e.inicio.astimezone(ad.ZONA).date() in dias:
            await ad._retirar(sesion, e, destino)
            n += 1
    return n


async def ocupado(sesion, dia: date, hora: time | None) -> bool:
    """¿Hay ese día una ocurrencia de una SERIE (no cancelada ni descartada) y, con hora, a menos de una hora? Lo que
    `agenda_detectada._ya_agendado` no veía: la citación de la sesión de los miércoles proponía otra actividad aunque la
    serie ya la tenía."""
    from minka import ocurrencias as oc
    from minka import tareas as svc
    from minka.api_agenda import _eventos_en, _ocurrencias

    tz = svc.zona()
    desde = datetime.combine(dia, time(0), tz)
    hasta = desde + timedelta(days=1)
    for e in await _eventos_en(sesion, desde, hasta):
        if not e.recurrencia or e.estado == "descartado":
            continue
        for i, _f in _ocurrencias(e, desde, hasta):
            if oc.estado_en(getattr(e, "ocurrencias", None), dia.isoformat(), e.estado) == "cancelado":
                continue
            if hora is None or e.todo_el_dia or abs((i - datetime.combine(dia, hora, tz)).total_seconds()) < 3600:
                return True
    return False
