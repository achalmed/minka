"""Reglas PURAS del módulo Tareas (2026-10-06): estados, prioridades, alta rápida en lenguaje
natural, plantillas de lista de verificación y rangos de las vistas. Sin base de datos: se
prueban en backend/tests/test_tareas.py. La base vive en servicios/tareas.py.

Alta rápida (al modo de Todoist): «revisar PL mañana 15:00 @usuario !alta #comision» →
título «revisar PL», plazo mañana a las 15:00, responsable la cuenta `usuario`, prioridad
alta y etiqueta «comision». Reconoce:

- fecha: hoy, mañana, pasado mañana, el lunes … domingo («próximo lunes» salta una semana),
  «en 3 días», «en 2 semanas», «próxima semana» (su lunes), 7/10, 7/10/2026, 2026-10-07,
  «7 de octubre»; con «para», «hasta» o «antes del» delante también;
- hora: 15:00, 3pm, 3:30 pm, 15 h, «a las 15»; una hora sin fecha es para hoy;
- @cuenta (responsable), !urgente !alta !normal !baja (o !! = alta, !!! = urgente), #etiqueta.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime, time, timedelta, timezone, tzinfo

ESTADOS = ("por_hacer", "en_curso", "en_espera", "hecha", "cancelada")
ETIQUETA_ESTADO = {
    "por_hacer": "Por hacer",
    "en_curso": "En curso",
    # 2026-11-09 (Edison): ningún flujo automático la usa; se nombra por lo que es, algo que depende de otro.
    "en_espera": "Esperando a otros",
    "hecha": "Hecha",
    "cancelada": "Cancelada",
}
ABIERTOS = ("por_hacer", "en_curso", "en_espera")
CERRADOS = ("hecha", "cancelada")

PRIORIDADES = ("baja", "normal", "alta", "urgente")
ETIQUETA_PRIORIDAD = {"baja": "Baja", "normal": "Normal", "alta": "Alta", "urgente": "Urgente"}
PESO_PRIORIDAD = {"urgente": 0, "alta": 1, "normal": 2, "baja": 3}

# Identificadores de lo que se puede vincular (los mismos del mapa de relaciones).
# `rend` (2026-10-18): una rendición de cuentas (api/rendiciones.py).
PREFIJOS_VINCULO = ("doc", "pl", "sr", "persona", "inst", "foto", "pedido", "evento", "tarea", "entrada", "rend")
_VINCULO = re.compile(r"^(%s):\d{1,9}$" % "|".join(PREFIJOS_VINCULO))


def vinculo_valido(destino: str) -> bool:
    return bool(_VINCULO.match((destino or "").strip()))


def normalizar(texto: str) -> str:
    """Minúsculas y sin tildes (la ñ se conserva)."""
    t = unicodedata.normalize("NFD", (texto or "").lower().replace("ñ", "\0"))
    return "".join(c for c in t if unicodedata.category(c) != "Mn").replace("\0", "ñ")


# --- búsqueda ------------------------------------------------------------------------------

# Sin la extensión unaccent, la base quita tildes con translate(): estas dos cadenas van juntas, letra por letra. Las
# mayúsculas con tilde también, por si la base no las baja con lower() (LC_CTYPE «C»).
CON_TILDE = "áéíóúüñàèìòùÁÉÍÓÚÜÑÀÈÌÒÙ"
SIN_TILDE = "aeiouunaeiou" * 2


def terminos_busqueda(q: str | None) -> list[str]:
    """Las palabras de una búsqueda, en minúsculas y sin tildes (la ñ como n, igual que `translate` en la base) y sin
    repetir. Vacía si no hay nada que buscar."""
    t = unicodedata.normalize("NFD", (q or "").lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    vistos: list[str] = []
    for palabra in t.split():
        if palabra not in vistos:
            vistos.append(palabra)
    return vistos


# --- alta rápida ---------------------------------------------------------------------------

_DIAS = {
    "lunes": 0, "martes": 1, "miercoles": 2, "jueves": 3, "viernes": 4, "sabado": 5, "domingo": 6,
}
_MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
    "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}
_PRIORIDAD_TOKEN = {
    "urgente": "urgente", "alta": "alta", "normal": "normal", "baja": "baja",
    "1": "urgente", "2": "alta", "3": "normal", "4": "baja",
}

_B = r"(?<![\w/:])"  # inicio de palabra (y no a mitad de una fecha u hora)
_E = r"(?![\w/:])"
_PREVIO = r"(?:(?:para|hasta|antes\s+del?|el|este|esta)\s+){0,2}"
_DIA_RE = r"(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)"
_MES_RE = r"(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)"


def _quitar(texto: str, m: re.Match) -> str:
    return texto[: m.start()] + " " + texto[m.end():]


def _hora(h: int, mi: int, sufijo: str | None) -> time | None:
    s = (sufijo or "").replace(".", "").replace(" ", "").lower()
    if s == "pm" and h < 12:
        h += 12
    elif s == "am" and h == 12:
        h = 0
    if 0 <= h <= 23 and 0 <= mi <= 59:
        return time(h, mi)
    return None


def _fecha_valida(a: int, m: int, d: int) -> date | None:
    try:
        return date(a, m, d)
    except ValueError:
        return None


def interpretar(texto: str, hoy: date, cuentas: list[str] | None = None) -> dict:
    """Desarma una línea de alta rápida. `cuentas`: los nombres de usuario que existen (para
    resolver @…; se acepta el inicio único de un nombre). Devuelve
    {titulo, fecha, hora, responsable, prioridad, etiquetas, reconocido, avisos}."""
    resto = f" {texto or ''} "
    reconocido: list[dict] = []
    avisos: list[str] = []
    cuentas = cuentas or []

    # @responsable
    responsable = None
    m = re.search(r"(?<![\w.])@([\w][\w.\-]*)", resto)
    if m:
        pedido = m.group(1).lower().rstrip(".")
        exacta = [c for c in cuentas if c.lower() == pedido]
        inicio = [c for c in cuentas if c.lower().startswith(pedido)]
        if exacta:
            responsable = exacta[0]
        elif len(inicio) == 1:
            responsable = inicio[0]
        else:
            avisos.append(f"No hay una cuenta «@{m.group(1)}»" if not inicio else f"«@{m.group(1)}» coincide con varias cuentas")
        if responsable:
            reconocido.append({"tipo": "responsable", "texto": m.group(0).strip()})
        resto = _quitar(resto, m)

    # !prioridad
    prioridad = None
    m = re.search(r"(?<!\w)!(urgente|alta|normal|baja|[1-4])(?!\w)", resto, re.I)
    if m:
        prioridad = _PRIORIDAD_TOKEN[m.group(1).lower()]
        reconocido.append({"tipo": "prioridad", "texto": m.group(0)})
        resto = _quitar(resto, m)
    else:
        m = re.search(r"(?<![\w!])(!{2,3})(?![\w!])", resto)
        if m:
            prioridad = "urgente" if len(m.group(1)) == 3 else "alta"
            reconocido.append({"tipo": "prioridad", "texto": m.group(0)})
            resto = _quitar(resto, m)

    # #etiquetas
    etiquetas: list[str] = []
    for m in list(re.finditer(r"(?<![\w&])#([\w][\w\-]*)", resto))[::-1]:
        etiquetas.insert(0, m.group(1).lower())
        reconocido.append({"tipo": "etiqueta", "texto": m.group(0)})
        resto = _quitar(resto, m)

    # hora
    hora = None
    patrones_hora = [
        (rf"{_B}(?:a\s+las?\s+)?(\d{{1,2}}):(\d{{2}})\s*(a\.?\s?m\.?|p\.?\s?m\.?)?{_E}", True),
        (rf"{_B}(?:a\s+las?\s+)?(\d{{1,2}})\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![\w])", False),
        (rf"{_B}(?:a\s+las?\s+)?(\d{{1,2}})\s*(?:h|hrs?|horas)(?![\w])", False),
        (rf"{_B}a\s+las?\s+(\d{{1,2}})(?![\w/:])", False),
    ]
    for patron, con_minutos in patrones_hora:
        m = re.search(patron, resto, re.I)
        if not m:
            continue
        if con_minutos:
            h = _hora(int(m.group(1)), int(m.group(2)), m.group(3))
        else:
            suf = m.group(2) if m.lastindex and m.lastindex >= 2 else None
            h = _hora(int(m.group(1)), 0, suf)
        if h is not None:
            hora = h
            reconocido.append({"tipo": "hora", "texto": m.group(0).strip()})
            resto = _quitar(resto, m)
            break

    # fecha
    fecha = None

    def tomar(m: re.Match, valor: date | None) -> None:
        nonlocal fecha, resto
        if valor is None:
            return
        fecha = valor
        reconocido.append({"tipo": "fecha", "texto": m.group(0).strip()})
        resto = _quitar(resto, m)

    reglas = [
        (rf"{_B}{_PREVIO}pasado\s+ma[ñn]ana{_E}", lambda m: hoy + timedelta(days=2)),
        (rf"{_B}{_PREVIO}ma[ñn]ana{_E}", lambda m: hoy + timedelta(days=1)),
        (rf"{_B}{_PREVIO}hoy{_E}", lambda m: hoy),
        (rf"{_B}{_PREVIO}en\s+(\d{{1,3}})\s+d[ií]as?{_E}", lambda m: hoy + timedelta(days=int(m.group(1)))),
        (rf"{_B}{_PREVIO}en\s+(\d{{1,2}})\s+semanas?{_E}", lambda m: hoy + timedelta(weeks=int(m.group(1)))),
        (rf"{_B}{_PREVIO}(?:la\s+)?pr[oó]xima\s+semana{_E}", lambda m: hoy + timedelta(days=7 - hoy.weekday())),
        (rf"{_B}{_PREVIO}(pr[oó]ximo\s+)?{_DIA_RE}{_E}", lambda m: _proximo_dia(hoy, m.group(2), bool(m.group(1)))),
        (rf"{_B}{_PREVIO}(\d{{4}})-(\d{{2}})-(\d{{2}}){_E}", lambda m: _fecha_valida(int(m.group(1)), int(m.group(2)), int(m.group(3)))),
        (rf"{_B}{_PREVIO}(\d{{1,2}})/(\d{{1,2}})(?:/(\d{{2,4}}))?{_E}", lambda m: _dia_mes(hoy, int(m.group(1)), int(m.group(2)), m.group(3))),
        (rf"{_B}{_PREVIO}(\d{{1,2}})\s+de\s+{_MES_RE}(?:\s+(?:de\s+|del\s+)?(\d{{4}}))?{_E}", lambda m: _dia_mes(hoy, int(m.group(1)), _MESES[normalizar(m.group(2))], m.group(3))),
    ]
    for patron, calcular in reglas:
        m = re.search(patron, resto, re.I)
        if m:
            tomar(m, calcular(m))
            if fecha is not None:
                break

    if hora is not None and fecha is None:
        fecha = hoy

    titulo = re.sub(r"\s+", " ", resto).strip(" ,;-–—")
    return {
        "titulo": titulo,
        "fecha": fecha.isoformat() if fecha else None,
        "hora": hora.strftime("%H:%M") if hora else None,
        "responsable": responsable,
        "prioridad": prioridad,
        "etiquetas": etiquetas,
        "reconocido": reconocido,
        "avisos": avisos,
    }


def _proximo_dia(hoy: date, nombre: str, proximo: bool) -> date:
    objetivo = _DIAS[normalizar(nombre)]
    salto = (objetivo - hoy.weekday()) % 7
    if proximo:
        salto = salto + 7 if salto else 7
    return hoy + timedelta(days=salto)


def _dia_mes(hoy: date, d: int, m: int, anio: str | None) -> date | None:
    if anio:
        a = int(anio)
        if a < 100:
            a += 2000
        return _fecha_valida(a, m, d)
    f = _fecha_valida(hoy.year, m, d)
    if f is not None and f < hoy - timedelta(days=31):
        f = _fecha_valida(hoy.year + 1, m, d)  # «3/1» en diciembre es el próximo enero
    return f


def plazo(fecha: str | None, hora: str | None, tz: tzinfo) -> tuple[datetime | None, bool]:
    """(vence_en, con_hora) desde fecha ISO y hora HH:MM. Sin hora: las 23:59 de ese día."""
    if not fecha:
        return None, False
    d = date.fromisoformat(fecha[:10])
    if hora:
        h, mi = (int(x) for x in hora[:5].split(":"))
        return datetime.combine(d, time(h, mi), tz), True
    return datetime.combine(d, time(23, 59), tz), False


# --- vistas --------------------------------------------------------------------------------

VISTAS = ("todas", "mias", "hoy", "vencidas", "semana", "sin_fecha", "hechas")


def rango_vista(vista: str, ahora: datetime, tz: tzinfo) -> tuple[datetime | None, datetime | None]:
    """Límites (desde, hasta) del plazo para una vista; None = sin límite. «hoy» incluye lo
    vencido (como Todoist: lo atrasado sigue siendo de hoy); «semana», hoy y los 7 días
    siguientes; «vencidas», lo que venció antes de este momento."""
    local = ahora.astimezone(tz)
    fin_hoy = datetime.combine(local.date(), time(23, 59, 59), tz)
    if vista == "hoy":
        return None, fin_hoy
    if vista == "vencidas":
        return None, ahora
    if vista == "semana":
        return None, fin_hoy + timedelta(days=7)
    return None, None


# Cuánto atrás se cuenta una tarea vencida (2026-11-12): «tarea.vencida» es el momento en que vence, no el atraso de
# siempre; la primera vuelta tras publicar no suelta de golpe todo lo vencido de antes.
VENTANA_VENCIDA = timedelta(hours=48)


def momento_de_vencer(vence_en: datetime, con_hora: bool, tz: tzinfo) -> datetime:
    """Cuándo vence de verdad: a su hora, o al terminar su día (local). Pura."""
    if con_hora:
        return vence_en
    dia = vence_en.astimezone(tz).date() + timedelta(days=1)
    return datetime(dia.year, dia.month, dia.day, tzinfo=tz)


def clave_vencida(tarea_id: int, vence_en: datetime) -> str:
    """La clave de «tarea.vencida»: una por tarea y por vencimiento (si se cambia el plazo y vuelve a vencer, otra)."""
    return f"tarea:{tarea_id}:vencida:{vence_en.isoformat()}"


def vencidas_por_contar(tareas, ahora: datetime, tz: tzinfo, ventana: timedelta = VENTANA_VENCIDA) -> list:
    """Las tareas abiertas que vencieron dentro de la `ventana`, con su clave: [(tarea, clave)]. Pura."""
    salida = []
    for t in tareas:
        if t.vence_en is None or not vencida_o_pasada(t, ahora, tz)[0]:
            continue
        if momento_de_vencer(t.vence_en, t.con_hora, tz) >= ahora - ventana:
            salida.append((t, clave_vencida(t.id, t.vence_en)))
    return salida


def vencida(vence_en: datetime | None, con_hora: bool, estado: str, ahora: datetime, tz: tzinfo) -> bool:
    """Una tarea con fecha (sin hora) vence al terminar su día; con hora, a esa hora."""
    if vence_en is None or estado in CERRADOS:
        return False
    if con_hora:
        return vence_en < ahora
    return vence_en.astimezone(tz).date() < ahora.astimezone(tz).date()


def es_actividad(titulo: str, origen: str = "", clase: str = "") -> bool:
    """Una reunión, un foro, una audiencia: algo que se celebra en una fecha, no un encargo. Lo elegido por una persona, o el
    título. Un vínculo a un evento no basta: «Enviar el acta», vinculada a la reunión, es una tarea. Pura."""
    if clase in CLASES:
        return clase == "externa"
    return origen != "automatica" and bool(_EXTERNA.match(normalizar(titulo or "").strip()))


def vencida_o_pasada(t, ahora: datetime, tz: tzinfo) -> tuple[bool, bool]:
    """(vencida, pasada) de una tarea (2026-11-24, Edison: «ese evento ya se habrá llevado a cabo»). Un encargo sin hacer
    vence y sigue pendiente; una actividad cuya fecha pasó ya se celebró: no vence, pasó. Una u otra, o ninguna."""
    cumplido = vencida(t.vence_en, t.con_hora, t.estado, ahora, tz)
    actividad = cumplido and es_actividad(getattr(t, "titulo", ""), getattr(t, "origen", "") or "", getattr(t, "clase", "") or "")
    return cumplido and not actividad, actividad


def ya_paso(t, ahora: datetime, tz: tzinfo) -> bool:
    """Pasó antes de hoy: deja de salir en lo de hoy y de avisarse (el mismo día sigue a la vista)."""
    return vencida_o_pasada(t, ahora, tz)[1] and t.vence_en.astimezone(tz).date() < ahora.astimezone(tz).date()


def orden_lista(t: dict) -> tuple:
    """Orden de «Mis tareas»: primero lo vencido y con plazo más cercano; con el mismo plazo, lo escrito a mano antes que
    lo automático (2026-11-09), después por prioridad y lo más reciente primero."""
    vence = t.get("vence_en") or "9999"
    return (t.get("estado") in CERRADOS, vence, bool(t.get("automatica")), PESO_PRIORIDAD.get(t.get("prioridad") or "normal", 2),
            -(t.get("id") or 0))


# --- plantillas de lista de verificación ---------------------------------------------------
#
# Genéricas (nada de la entidad): lo que se repite en el trabajo parlamentario según el
# análisis del chat del equipo. `dias` es el desfase respecto de la fecha de referencia
# (inicio de la semana, día de la sesión, fecha de inicio del proyecto). Aplicar una plantilla
# crea UNA tarea con su lista de verificación o, con `separar`, una lista con una tarea por
# paso y su propio plazo.

PLANTILLAS: dict[str, dict] = {
    "semana_representacion": {
        "nombre": "Semana de representación",
        "descripcion": "De la programación a la rendición de viáticos. Fecha de referencia: el lunes de la semana.",
        "referencia": "Inicio de la semana",
        "pasos": [
            ("Oficio de fechas de la semana de representación", -20),
            ("Oficios de visita a las instituciones", -10),
            ("Solicitud de viáticos y pasajes", -7),
            ("Pasajes de los acompañantes", -7),
            ("Agenda de campo confirmada", -2),
            ("Bitácora diaria de actividades", 4),
            ("Fotos de cada actividad en la Fototeca", 4),
            ("Borrador del informe", 7),
            ("Revisión y firma del informe", 9),
            ("Ingreso del informe al trámite documentario", 10),
            ("Rendición de viáticos", 10),
        ],
    },
    "sesion_comision": {
        "nombre": "Sesión de comisión",
        "descripcion": "Preparar, asistir y registrar una sesión. Fecha de referencia: el día de la sesión.",
        "referencia": "Día de la sesión",
        "pasos": [
            ("Descargar la citación y la agenda", -2),
            ("Reunir los proyectos de ley de la agenda", -2),
            ("Pedir opinión al asesor sobre cada punto", -1),
            ("Ayuda memoria para la sesión", -1),
            ("Asistir a la sesión (o acreditar al acompañante)", 0),
            ("Registrar acuerdos y el acta", 1),
        ],
    },
    "proyecto_ley": {
        "nombre": "Proyecto de ley",
        "descripcion": "Del primer avance al registro del número de ingreso. Fecha de referencia: el inicio del trabajo.",
        "referencia": "Inicio del trabajo",
        "pasos": [
            ("Primer avance del texto", 0),
            ("Revisión y observaciones del equipo", 3),
            ("Firma del titular", 5),
            ("Firmas de adhesión de otros despachos", 7),
            ("Validar las firmas digitales", 8),
            ("Ingreso al trámite documentario", 9),
            ("Registrar el número y la fecha de ingreso", 10),
        ],
    },
    "pedido_informacion": {
        "nombre": "Pedido de información",
        "descripcion": "Oficio con plazo de respuesta. Fecha de referencia: el día del envío.",
        "referencia": "Día del envío",
        "pasos": [
            ("Redactar y numerar el oficio", -1),
            ("Firmar y enviar; archivar el cargo", 0),
            ("Seguimiento del trámite a los 7 días", 7),
            ("Reiterar si no hay respuesta", 15),
            ("Registrar la respuesta y vincularla al oficio", 20),
        ],
    },
    # Los pedidos administrativos de la entidad y el ingreso y la salida de su personal (2026-12-22, etapa S5 de
    # `qillqa/docs/plataforma/propuesta-std.md` §9.3 y §9.4): lo que se pide por los sistemas de la intranet del Congreso
    # (órdenes de trabajo, logística, formularios de accesos, contrataciones) y hoy se sigue de memoria. No copia el
    # trámite: anota qué se pidió, con qué número, y obliga a mirarlo a la semana.
    "pedido_administrativo": {
        "nombre": "Pedido administrativo",
        "descripcion": "Mantenimiento, bienes o servicios pedidos al Congreso. Fecha de referencia: el día del pedido.",
        "referencia": "Día del pedido",
        "pasos": [
            ("Registrar el pedido en el sistema del Congreso (orden de trabajo o requerimiento de logística)", 0),
            ("Anotar aquí el número que dio el sistema y qué se pidió", 0),
            ("Mirar su estado a la semana; si no se movió, llamar al área", 7),
            ("Recibir lo pedido y dar la conformidad", 14),
        ],
    },
    "pedido_accesos": {
        "nombre": "Pedido de accesos",
        "descripcion": "Accesos a sistemas, carpetas o red para una persona. Fecha de referencia: el día del pedido.",
        "referencia": "Día del pedido",
        "pasos": [
            ("Listar los accesos que necesita: sistemas con su perfil, carpetas compartidas, red, acceso remoto", 0),
            ("Registrar el formulario de accesos y anotar aquí su número", 0),
            ("Confirmar la aprobación y la autorización de cada ítem", 3),
            ("Probar cada acceso con la persona", 7),
        ],
    },
    "ingreso_personal": {
        "nombre": "Ingreso de personal",
        "descripcion": "Todo lo que hay que pedir cuando alguien entra al despacho. Fecha de referencia: su primer día.",
        "referencia": "Primer día de trabajo",
        "pasos": [
            ("Requerimiento de personal presentado y aprobado", -10),
            ("Documentos de la persona entregados a Recursos Humanos", -5),
            ("Correo institucional y usuario de red pedidos", -3),
            ("Accesos a los sistemas pedidos (trámite documentario y los que use)", -3),
            ("Usuario de Qillqa creado, con su rol y su clave temporal", 0),
            ("Fotocheck y clave telefónica", 2),
            ("Ficha en el Directorio y en el equipo de la entidad", 2),
            ("Probar con la persona cada acceso pedido", 5),
        ],
    },
    "salida_personal": {
        "nombre": "Salida de personal",
        "descripcion": "Todo lo que hay que dar de baja cuando alguien deja el despacho. Fecha de referencia: su último día.",
        "referencia": "Último día de trabajo",
        "pasos": [
            ("Requerimiento de cese presentado", -5),
            ("Entrega de cargo: pendientes, documentos y archivos", -1),
            ("Reasignar sus tareas y sus documentos en trámite", 0),
            ("Usuario de Qillqa desactivado", 0),
            ("Baja de los accesos a sistemas, carpetas y acceso remoto", 0),
            ("Devolución de equipos, fotocheck y llaves", 0),
            ("Baja del correo y de la clave telefónica", 3),
            ("Confirmar con Informática que no queda ningún acceso activo", 7),
        ],
    },
    # Los formatos de la casa que el despacho llena para un acto (2026-12-22, etapa S6 de la propuesta del STD, P1): la
    # sala para un evento, la sala de conferencias de prensa y las atenciones protocolares en el aeropuerto. Los pasos
    # son los datos que pide cada formato del portal del Congreso, para tenerlos antes de llenarlo; el formato se sigue
    # presentando en el suyo.
    "evento_en_sala": {
        "nombre": "Evento en una sala del Congreso",
        "descripcion": "Pedir una sala para un evento con el formato del portal. Fecha de referencia: el día del evento.",
        "referencia": "Día del evento",
        "pasos": [
            ("Definir el evento: nombre, fecha, hora de inicio y de fin, y quién lo solicita", -10),
            ("Listar el requerimiento: aforo, mesa, sonido, proyector, transmisión", -10),
            ("Llenar la «Solicitud para uso de salas para eventos» y hacerla firmar por el diputado", -8),
            ("Presentar la solicitud y anotar aquí la sala asignada", -7),
            ("Autorizar el ingreso de los invitados", -2),
            ("El diputado debe estar presente durante el evento: confirmarlo en su agenda", -1),
        ],
    },
    "conferencia_de_prensa": {
        "nombre": "Conferencia de prensa",
        "descripcion": "Pedir la sala de conferencias de prensa con el formato del portal. Fecha de referencia: el día de la conferencia.",
        "referencia": "Día de la conferencia",
        "pasos": [
            ("Definir el tema, el día y la hora", -3),
            ("Listar a los invitados que acompañan al diputado", -3),
            ("Listar los requerimientos: micrófonos, pantalla, transmisión", -3),
            ("Llenar la «Solicitud para el uso de la Sala de Conferencia de Prensa» y presentarla", -2),
            ("Convocar a los medios y preparar la nota de prensa", -1),
            ("Publicar el resumen y las fotos", 0),
        ],
    },
    "atencion_en_aeropuerto": {
        "nombre": "Atención protocolar en el aeropuerto",
        "descripcion": "Pedir a Protocolo la atención de una autoridad que viaja. Una ficha por cada atención y por cada fecha. "
                       "Fecha de referencia: el día del vuelo.",
        "referencia": "Día del vuelo",
        "pasos": [
            ("Reunir los datos de quien viaja: nombres completos, cargo, código de reserva, pasaporte y celular", -5),
            ("Reunir los datos del vuelo: aerolínea, número, origen o destino y hora", -5),
            ("Llenar la «Solicitud de atenciones protocolares» con el solicitante autorizado de la entidad", -4),
            ("Enviarla a Protocolo con al menos dos días útiles de anticipación (para sábado o domingo, hasta el jueves)", -4),
            ("Confirmar con Protocolo que la atención está coordinada", -1),
        ],
    },
}


def plantillas_publicas() -> list[dict]:
    return [
        {"clave": k, "nombre": v["nombre"], "descripcion": v["descripcion"], "referencia": v["referencia"],
         "pasos": [{"texto": t, "dias": d} for t, d in v["pasos"]]}
        for k, v in PLANTILLAS.items()
    ]


def checklist_de(clave: str) -> list[dict]:
    p = PLANTILLAS[clave]
    return [{"id": f"p{i + 1}", "texto": t, "hecha": False} for i, (t, _) in enumerate(p["pasos"])]


def pasos_con_fecha(clave: str, referencia: date) -> list[tuple[str, date]]:
    return [(t, referencia + timedelta(days=d)) for t, d in PLANTILLAS[clave]["pasos"]]


def limpiar_checklist(items) -> list[dict]:
    """Normaliza la lista de verificación que llega del cliente."""
    salida = []
    for i, it in enumerate(items or []):
        if not isinstance(it, dict):
            continue
        texto = str(it.get("texto") or "").strip()[:500]
        if not texto:
            continue
        salida.append({"id": str(it.get("id") or f"c{i + 1}")[:20], "texto": texto, "hecha": bool(it.get("hecha"))})
    return salida[:200]


def limpiar_etiquetas(etiquetas) -> list[str]:
    vistas: list[str] = []
    for e in etiquetas or []:
        e = re.sub(r"\s+", "-", str(e).strip().lstrip("#").lower())[:40]
        if e and e not in vistas:
            vistas.append(e)
    return vistas[:20]


def ahora_utc() -> datetime:
    return datetime.now(timezone.utc)


# --- «Mis tareas» para un programa de fuera (2026-10-26) ---------------------------------------
# Lo lee la suite personal del autor que las lleva a Super Productivity por la API REST de este (meta/docs/decisiones.md
# §5.2): Minka solo ofrece, no escribe allá. Lo justo para verla y cerrarla: sin descripción, comentarios ni vínculos.
CERRADAS_DIAS_EXTERNO = 30


def tarea_externa(t, tz: tzinfo) -> dict:
    """Una tarea (el modelo o algo con sus atributos) como la ve un programa de fuera. `vence_dia` es el día del plazo
    en la zona de la entidad; `vence_en`, el instante, solo si el plazo tiene hora."""
    vence = t.vence_en.astimezone(tz) if t.vence_en else None
    return {
        "id": t.id,
        "titulo": t.titulo,
        "estado": t.estado,
        "estado_nombre": ETIQUETA_ESTADO.get(t.estado, t.estado),
        "cerrada": t.estado in CERRADOS,
        "prioridad": t.prioridad,
        "vence_dia": vence.date().isoformat() if vence else None,
        "vence_en": vence.isoformat() if vence and t.con_hora else None,
        "enlace": f"/tareas?tarea={t.id}",
        "actualizado_en": t.actualizado_en.astimezone(tz).isoformat() if t.actualizado_en else None,
        "cerrada_en": t.cerrada_en.astimezone(tz).isoformat() if t.cerrada_en else None,
    }


# --- Matriz de Eisenhower (2026-10-08) -------------------------------------------------------
# Cada tarea cae SOLA en su cuadrante: nadie la ordena a mano (Edison: «con solo llenar un
# evento debe ir ordenándose en el calendario, en la matriz, en el tablero»).
CUADRANTES = ("hacer", "planificar", "delegar", "despues")
DIAS_URGENTE = 2


def es_urgente(vence_en: datetime | None, prioridad: str, ahora: datetime) -> bool:
    """Urgente = vence en 2 días o menos (o ya venció), o se marcó «urgente»."""
    if prioridad == "urgente":
        return True
    return vence_en is not None and vence_en <= ahora + timedelta(days=DIAS_URGENTE)


def es_importante(importante: bool, prioridad: str) -> bool:
    """Importante = se marcó así, o tiene prioridad alta. «Urgente» habla del tiempo, no de la
    importancia: por eso una tarea urgente sin marcar cae en «Delegar»."""
    return importante or prioridad == "alta"


def cuadrante(vence_en: datetime | None, prioridad: str, importante: bool, ahora: datetime) -> str:
    u = es_urgente(vence_en, prioridad, ahora)
    i = es_importante(importante, prioridad)
    return "hacer" if u and i else "planificar" if i else "delegar" if u else "despues"


# --- pegar un plan de tareas (2026-10-12; bloque `plan-de-tareas`, POST /api/tareas/pegar) ---------

_TRATAMIENTOS = {"sr", "sra", "srta", "senor", "senora", "lic", "dr", "dra", "ing", "abg", "abog", "prof", "mg", "el", "la", "don", "dona"}


def _palabras(texto: str) -> list[str]:
    return [p for p in re.split(r"[^\wñ]+", normalizar(texto)) if p and p not in _TRATAMIENTOS]


def casar_responsable(nombre: str, usuarios: list[dict]) -> dict | None:
    """Un nombre del pegado → la cuenta del equipo (`{id, usuario, nombre, …}` de
    `usuarios_activos`) que le corresponde SIN ambigüedad; None si nadie o varios.

    Casa por la cuenta («@asesor1» o «asesor1»), por el nombre completo, o por palabras: todas
    las del pegado están en el nombre de una sola persona («María» o «María Quispe» casan con
    «María Elena Quispe Rojas» si nadie más se llama así). Ignora tratamientos (Sr., Lic., Dra.)."""
    crudo = normalizar(nombre or "").strip().lstrip("@").strip()
    if not crudo:
        return None
    exactas = [u for u in usuarios if crudo in (normalizar(u.get("usuario") or ""), normalizar(u.get("nombre") or "").strip())]
    if len(exactas) == 1:
        return exactas[0]
    buscadas = _palabras(crudo)
    if not buscadas:
        return None
    candidatas = [u for u in usuarios if set(buscadas) <= set(_palabras(u.get("nombre") or ""))]
    return candidatas[0] if len(candidatas) == 1 else None


def clave_tarea(titulo: str) -> str:
    """El título comparable para no duplicar: sin tildes, mayúsculas, puntuación ni espacios de más."""
    return " ".join(re.split(r"[^\wñ]+", normalizar(titulo or ""))).strip()


# --- clase: interna o externa (2026-10-18) -------------------------------------------------
#
# Edison: «distinguir las tareas internas de la entidad (subir cargos, firmar, trámites) de las
# actividades o agendas externas (reuniones, audiencias, compromisos institucionales)». La decide
# una persona en la ficha (`clase`); si no, el sistema: lo que crea solo el trámite es interno; lo
# vinculado a un evento de la agenda o que empieza por ir, asistir, reunirse… es externo.

CLASES = {"interna": "Interna", "externa": "Externa"}
_EXTERNA = re.compile(
    r"^(asistir|acudir|ir|participar|acompa[nñ]ar|viajar|visitar|visita|reunion|reunirse|audiencia|sesion|"
    r"mesa (?:tecnica|de trabajo|de dialogo)|foro|ceremonia|inauguracion|entrevista|conferencia|congreso|"
    r"juramentacion|recibir a|atender a|exponer|presentarse|inspeccion|desfile|asamblea|taller|conversatorio)\b"
)


def clase_tarea(titulo: str, origen: str = "", clase: str = "", vinculos: list[str] | None = None) -> str:
    """«interna» o «externa». Pura."""
    if clase in CLASES:
        return clase
    if origen == "automatica":
        return "interna"
    if any(str(v).startswith("evento:") for v in vinculos or []):
        return "externa"
    return "externa" if _EXTERNA.match(normalizar(titulo or "").strip()) else "interna"


# --- ¿ya existe algo parecido? (2026-10-18) ------------------------------------------------
#
# Al pegar el resultado de un prompt o al escribir una tarea nueva, el sistema avisa si ya hay una
# parecida y deja abrirla antes de crear otra. El mismo criterio que `evento_parecido` (Jaccard de
# palabras de 4 letras o más), con una salvedad: si los dos títulos citan números (el 0149 de un
# oficio) y no son los mismos, no son la misma tarea.

UMBRAL_PARECIDO = 0.6


def _cifras(texto: str) -> set[str]:
    return {c.lstrip("0") or "0" for c in re.findall(r"\d{2,}", texto or "")}


def parecido(a: str, b: str, mismo_dia: bool = False) -> float:
    """0 a 1,25: cuánto se parecen dos títulos (+0,25 si vencen o empiezan el mismo día). Pura."""
    if clave_tarea(a) and clave_tarea(a) == clave_tarea(b):
        return 1.0 + (0.25 if mismo_dia else 0.0)
    ca, cb = _cifras(a), _cifras(b)
    if ca and cb and ca != cb:
        return 0.0
    pa = {p for p in clave_tarea(a).split() if len(p) >= 4}
    pb = {p for p in clave_tarea(b).split() if len(p) >= 4}
    if not pa or not pb:
        return 0.0
    return len(pa & pb) / len(pa | pb) + (0.25 if mismo_dia else 0.0)


# --- a mano o automática (2026-11-09) ------------------------------------------------------
#
# La secretaria se perdía entre lo que crea el sistema. A MANO es lo que entró por una persona: la ficha o el alta rápida
# (`qillqa`), el pegado de un prompt (`pegado`) y lo que alguien importó (`superproductivity`, `ics`). AUTOMÁTICA es lo
# demás: el trámite de los oficios (`automatica`), Inteligencia Legislativa (`inteligencia`), las reglas de eventos
# (`regla`) y cualquier módulo que cree tareas mañana por «tareas.v1».

ORIGENES_PERSONA = ("qillqa", "pegado", "superproductivity", "ics")
PROCEDENCIAS = ("manuales", "automaticas", "todas")


def es_automatica(origen: str) -> bool:
    return (origen or "qillqa") not in ORIGENES_PERSONA


# --- títulos en tipo oración (2026-11-09) --------------------------------------------------
#
# Un título que copia el de un proyecto de ley o un asunto gritado («Ley que DECLARA DE NECESIDAD PÚBLICA…») se lee en
# tipo oración. Solo se tocan los TRAMOS de tres o más palabras en mayúsculas con al menos dos palabras largas; dentro,
# se respetan las siglas (las conocidas y toda palabra sin vocales: MTC, PNP), los romanos, lo que lleva cifras y los
# nombres de lugar y de institución conocidos. Lo que escribe una persona no pasa por aquí.

SIGLAS = {
    "PL", "CUI", "UGEL", "DL", "DS", "DU", "RM", "RD", "RS", "RJ", "RG", "CR", "CD", "MEF", "MINSA", "MINEDU", "MIDIS",
    "MIMP", "MIMDES", "MINAGRI", "MIDAGRI", "MINAM", "MINEM", "MINJUS", "MININTER", "MINDEF", "MINCETUR", "PRODUCE",
    "SUNAT", "SUNARP", "SUNEDU", "SUSALUD", "SUNAFIL", "ONP", "ESSALUD", "PCM", "GORE", "DRE", "DREA", "DIRESA", "ANA",
    "OEFA", "OSCE", "SIAF", "SEACE", "ONG", "EIRL", "SAC", "PNP", "FFAA", "JNE", "ONPE", "RENIEC", "INEI", "SERVIR",
    "CTS", "IGV", "UIT", "TUPA", "ROF", "MOF", "CAS", "SIS", "IE", "IIEE", "UE", "UNSCH", "UNI", "UNMSM", "OCI", "CGR",
    "PIP", "PIA", "PIM", "EPS", "SEDAPAL", "COFOPRI", "PRONIED", "PRONABEC", "QALI", "WARMA", "JUNTOS", "FONCODES",
    "PROVIAS", "DEVIDA", "INDECI", "CENEPRED", "SENAMHI", "OSINERGMIN", "OSIPTEL", "SUNASS", "INDECOPI", "APCI", "OIT",
    "OMS", "OEA", "ONU", "EE", "UU", "TC", "PJ", "MP", "JNJ", "DP", "TUO", "NTP", "RER", "EIA", "PAD",
}
_NOMBRES = {
    # Los departamentos y sus capitales, el país y las instituciones que se escriben con mayúscula.
    "AMAZONAS", "ANCASH", "ÁNCASH", "APURIMAC", "APURÍMAC", "AREQUIPA", "AYACUCHO", "CAJAMARCA", "CALLAO", "CUSCO", "CUZCO",
    "HUANCAVELICA", "HUANUCO", "HUÁNUCO", "ICA", "JUNIN", "JUNÍN", "LAMBAYEQUE", "LIBERTAD", "LIMA", "LORETO",
    "MADRE", "DIOS", "MOQUEGUA", "PASCO", "PIURA", "PUNO", "MARTIN", "MARTÍN", "TACNA", "TUMBES", "UCAYALI",
    "CHACHAPOYAS", "HUARAZ", "ABANCAY", "HUAMANGA", "AYACUCHO", "CHICLAYO", "TRUJILLO", "IQUITOS", "MAYNAS", "PUERTO",
    "MALDONADO", "CERRO", "MOYOBAMBA", "PUCALLPA", "HUANCAYO", "TARAPOTO", "JULIACA", "CHIMBOTE", "SULLANA",
    "PERU", "PERÚ", "CONGRESO", "REPÚBLICA", "REPUBLICA", "ESTADO", "NACIÓN", "NACION",
}
# Antes de su número («LEY N.° 30057», «OFICIO 12») el nombre de una norma o un documento va con mayúscula.
_CON_NUMERO = {"LEY", "DECRETO", "RESOLUCIÓN", "RESOLUCION", "ORDENANZA", "OFICIO", "INFORME", "MEMORANDO", "CARTA", "ACUERDO", "EXPEDIENTE"}
_NUMERO = re.compile(r"^(?:N\.?\s?°|N[º°]|\d)")
_ROMANO = re.compile(r"^X{0,3}(IX|IV|V?I{0,3})$")
_VOCAL = re.compile(r"[AEIOUÁÉÍÓÚÜ]")


def _letras(token: str) -> str:
    return "".join(c for c in token if c.isalpha())


_CONJUNCIONES = {"Y", "E", "O", "U", "A"}


def _gritada(token: str) -> bool:
    letras = _letras(token)
    return (len(letras) >= 2 or letras in _CONJUNCIONES) and letras.isupper() and not any(c.isdigit() for c in token)


def _conserva(letras: str) -> bool:
    if letras in _CONJUNCIONES:
        return False
    return letras in SIGLAS or bool(_ROMANO.match(letras)) or (len(letras) >= 2 and not _VOCAL.search(letras))


def tipo_oracion(texto: str) -> str:
    """El texto con sus tramos en mayúsculas pasados a tipo oración (siglas, cifras y nombres conocidos intactos). Pura e
    idempotente."""
    if not texto:
        return texto or ""
    partes = re.split(r"(\s+)", texto)
    palabras = [i for i, p in enumerate(partes) if p and not p.isspace()]
    tramos: list[list[int]] = []
    actual: list[int] = []
    for i in palabras:
        if _gritada(partes[i]):
            actual.append(i)
        elif any(c.isdigit() for c in partes[i]) or len(_letras(partes[i])) <= 1:
            # «3», «N.°», «30057,» o «—»: no cortan el tramo ni se tocan.
            continue
        else:
            if actual:
                tramos.append(actual)
            actual = []
    if actual:
        tramos.append(actual)
    salida = list(partes)
    for tramo in tramos:
        largas = [i for i in tramo if len(_letras(partes[i])) >= 4 and not _conserva(_letras(partes[i]))]
        if len(tramo) < 3 or len(largas) < 2:
            continue
        for i in tramo:
            letras = _letras(partes[i])
            if _conserva(letras):
                continue
            minus = partes[i].lower()
            siguiente = next((partes[j] for j in palabras if j > i), "")
            nombre = letras in _NOMBRES or (letras in _CON_NUMERO and bool(_NUMERO.match(siguiente)))
            salida[i] = minus[:1].upper() + minus[1:] if nombre else minus
        # Al empezar el texto o una frase («Revisar: …», «… . Ley»), la primera letra va en mayúscula.
        primero = tramo[0]
        previo = "".join(salida[:primero]).rstrip()
        if not previo or previo[-1] in ".:;!?¿¡(«\"":
            salida[primero] = salida[primero][:1].upper() + salida[primero][1:]
    return "".join(salida)


# --- lo que se sugiere al despacho (2026-11-09) --------------------------------------------
#
# Listas y etiquetas GENÉRICAS del trabajo parlamentario (nada de un despacho en particular): una lista agrupa las tareas
# de un frente; una etiqueta dice qué hay que hacer o de qué tema trata. Ninguna repite urgencia, importancia, estado ni
# clase, que ya dicen la matriz y el tablero. Una lista sugerida se crea cuando alguien la elige.

LISTAS_SUGERIDAS = [
    {"nombre": "Pleno", "descripcion": "Lo que se lleva o se sigue en las sesiones del Pleno."},
    {"nombre": "Comisiones", "descripcion": "Dictámenes, sesiones y pedidos de las comisiones."},
    {"nombre": "Semana de representación", "descripcion": "Programación, visitas, viáticos e informe de la semana."},
    {"nombre": "Fiscalización y pedidos de información", "descripcion": "Oficios de fiscalización, pedidos y su respuesta."},
    {"nombre": "Proyectos de ley", "descripcion": "Redacción, presentación y seguimiento de los proyectos."},
    {"nombre": "Atención ciudadana", "descripcion": "Casos, audiencias y pedidos de la ciudadanía."},
    {"nombre": "Prensa", "descripcion": "Notas, entrevistas, publicaciones y transmisiones."},
    {"nombre": "Administración de la entidad", "descripcion": "Personal, logística, viáticos y rendiciones."},
]

ETIQUETAS_SUGERIDAS = [
    {"grupo": "Acción", "etiquetas": ["llamar", "escribir", "imprimir", "coordinar", "investigar", "visitar"]},
    {"grupo": "Tema", "etiquetas": ["educación", "salud", "presupuesto", "obras", "agua", "seguridad", "agro", "transporte"]},
]


# --- la vista que recuerda cada persona (2026-11-09) ---------------------------------------

PREFERENCIAS_VISTA = {"procedencia": ("manuales", "automaticas", "todas"), "clase": ("todas", "interna", "externa")}
PREFERENCIAS_OMISION = {"procedencia": "manuales", "clase": "todas"}


def limpiar_preferencias(valor: dict | None) -> dict:
    """Solo las claves y los valores conocidos; lo demás, el de omisión. Pura."""
    v = valor if isinstance(valor, dict) else {}
    return {k: (v.get(k) if v.get(k) in permitidos else PREFERENCIAS_OMISION[k]) for k, permitidos in PREFERENCIAS_VISTA.items()}
