"""Reglas PURAS de la Agenda (2026-10-06): tipos y estados de evento, recurrencia (diaria,
semanal, mensual y anual desde el 2026-11-09), detección de choques y calendario ICS (RFC 5545) de ida y vuelta. Sin base de datos:
se prueban en backend/tests/test_agenda.py. Sin dependencias: el ICS se escribe y se lee a
mano (lo justo para Google Calendar, Outlook, Thunderbird y Super Productivity).

Recurrencia: {"frecuencia": "semanal", "intervalo": 1, "dias": [1, 2], "hasta": "2026-12-15"}
con 0 = lunes … 6 = domingo; las demás formas, en `limpiar_recurrencia`. Las ocurrencias se
calculan en la HORA LOCAL de la entidad (una sesión de las 15:00 sigue a las 15:00 aunque
cambie el horario de verano en otra zona) y se devuelven con zona.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime, time, timedelta, timezone, tzinfo
from zoneinfo import ZoneInfo

TIPOS = {
    "pleno": "Pleno",
    "comision": "Comisión",
    "despacho": "Reunión en el despacho",
    "externa": "Reunión o evento externo",
    "semana_representacion": "Semana de representación",
    "medio": "Medio o entrevista",
    "otro": "Otro",
}
ESTADOS = {
    "propuesto": "Por confirmar",
    "confirmado": "Confirmado",
    "suspendido": "Suspendido",
    "realizado": "Realizado",
    "cancelado": "Cancelado",
    "descartado": "Descartado",
}
INACTIVOS = ("suspendido", "cancelado", "descartado")
# Una SOLICITUD (2026-10-18, Edison: «el calendario y la agenda oficial del diputado solo muestran
# lo confirmado»): lo pedido por un gremio, una institución o detectado en un documento espera en la
# lista «Por confirmar» hasta que alguien lo confirma (pasa al calendario) o lo descarta. Ni el
# calendario, ni la programación del día, ni los recordatorios, ni el tema «Agenda» del chat, ni el
# ICS muestran una solicitud.
POR_CONFIRMAR = "propuesto"
SOLICITUD = ("propuesto", "descartado")
MODALIDADES = {"presencial": "Presencial", "virtual": "Virtual", "mixta": "Mixta"}
ROLES_PARTICIPANTE = {"titular": "Titular", "acompana": "Acompaña", "responsable": "Responsable", "invitado": "Invitado"}
# Lo que el titular no puede partir en dos: un choque entre estos tipos es grave.
TIPOS_OFICIALES = ("pleno", "comision")
DURACION_POR_OMISION = timedelta(hours=1)
_DIAS_ICS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
MAX_OCURRENCIAS = 2000


# --- la Semana de representación: sin sesiones ordinarias (2026-10-31) -------------------------
# Edison: «dentro de la semana de representación no hay sesión ordinaria». Una ORDINARIA es una SERIE del
# Pleno o de una comisión (lo que se repite cada semana; una extraordinaria se agenda suelta). Su ocurrencia en
# un día de una Semana se omite sola, se muestra aparte y se puede reactivar; la regla entera se apaga en el
# ajuste «agenda_ordinarias_en_sr» ({"omitir": bool, "reactivadas": ["<id>:<fecha>"]}).


# Una serie del Pleno cargada con otro tipo (2026-11-01: «PLENO DE SESIÓN» como reunión en el despacho) también es
# ordinaria: se reconoce por el título, sin tildes ni mayúsculas.
_ORDINARIA_POR_TITULO = re.compile(r"\b(pleno|sesion ordinaria)\b")


def _sin_tildes(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", (texto or "").lower()) if unicodedata.category(c) != "Mn")


def es_ordinaria(tipo: str | None, recurrencia: dict | None, titulo: str = "") -> bool:
    return bool(recurrencia) and (tipo in TIPOS_OFICIALES or bool(_ORDINARIA_POR_TITULO.search(_sin_tildes(titulo))))


def dias_de_semanas(semanas: list[dict], desde: date, hasta: date) -> dict[str, str]:
    """{fecha ISO: rótulo} de los días de [desde, hasta] que caen en alguna semana ({inicio, fin, rotulo}, fechas
    ISO; sin fin, un solo día). Una semana mal escrita se ignora. Pura."""
    dias: dict[str, str] = {}
    for s in semanas or []:
        try:
            ini = date.fromisoformat(str(s.get("inicio") or "")[:10])
            fin = date.fromisoformat(str(s.get("fin") or "")[:10]) if s.get("fin") else ini
        except ValueError:
            continue
        d = max(ini, desde)
        while d <= min(fin, hasta):
            dias.setdefault(d.isoformat(), str(s.get("rotulo") or "Semana de representación"))
            d += timedelta(days=1)
    return dias


def ajuste_sr(valor) -> dict:
    """El ajuste limpio; sin guardar, se omite. Pura."""
    v = valor if isinstance(valor, dict) else {}
    reactivadas = sorted({str(x) for x in v.get("reactivadas") or [] if re.fullmatch(r"\d+:\d{4}-\d{2}-\d{2}", str(x))})
    return {"omitir": v.get("omitir") is not False, "reactivadas": reactivadas}


def en_semana(evento_id: int, tipo: str | None, recurrencia: dict | None, fecha: str, dias: dict[str, str],
              ajuste: dict, titulo: str = "") -> tuple[str, bool]:
    """(rótulo de la semana, ¿se omite?) de una ocurrencia; ('', False) si no es una ordinaria en una Semana. Pura."""
    rotulo = dias.get(fecha, "") if es_ordinaria(tipo, recurrencia, titulo) else ""
    if not rotulo:
        return "", False
    return rotulo, ajuste["omitir"] and f"{evento_id}:{fecha}" not in ajuste["reactivadas"]


def en_calendario(estado: str | None) -> bool:
    """¿Va al calendario (y a todo lo que lo alimenta)? Todo menos una solicitud."""
    return (estado or "confirmado") not in SOLICITUD


# De dónde viene lo que espera en «Por confirmar» (2026-11-23, Edison: «filtros que la secretaria pueda usar»): por qué
# camino llegó la solicitud, en el orden en que la lista los ofrece.
ORIGENES_SOLICITUD = {"mesa": "Mesa de partes", "documentos": "Gestión documental", "reunion": "Solicitud de reunión",
                      "manual": "Manual"}


def origen_de_solicitud(origen: str | None, vinculos: list[str] | None, externo_id: str | None = "") -> str:
    """La clave de `ORIGENES_SOLICITUD` de una solicitud (pura): lo que vino con un recibido, de la Mesa de partes; lo
    detectado en un documento propio o vinculado a él, de Gestión documental; lo pedido por el chat o el bot, una
    solicitud de reunión; lo demás, lo que alguien anotó a mano en la Agenda."""
    destinos = [str(v) for v in vinculos or []]
    externo = str(externo_id or "")
    if any(v.startswith("entrada:") for v in destinos) or externo.startswith("entrada:"):
        return "mesa"
    if origen == "detectado" or externo.startswith("doc:") or any(v.startswith("doc:") for v in destinos):
        return "documentos"
    if origen in ("chat", "telegram", "bot"):
        return "reunion"
    return "manual"


def anunciable(estado: str | None) -> bool:
    """¿Se cuenta en el chat como «Agendado»? Lo confirmado (no lo cancelado ni lo suspendido)."""
    return en_calendario(estado) and (estado or "confirmado") not in INACTIVOS


def estado_de_pegado(confirmacion: str | None) -> str:
    """El estado con que entra una actividad pegada: si el prompt anota cómo o hasta cuándo se
    confirma la asistencia, es una invitación o un pedido aún sin respuesta → por confirmar."""
    return POR_CONFIRMAR if (confirmacion or "").strip() else "confirmado"


def momentos_de_pegado(actividad: dict) -> tuple[str, str | None, bool, list[str]]:
    """(inicio, fin, todo_el_dia, avisos) de una actividad leída del prompt, en hora local ISO.

    El `fin` puede venir SIN hora: es el último día de un PERIODO («del 25 al 29 de enero»). Hasta el 2026-12-31 se
    descartaba por no traer hora y la Semana de representación quedaba en un solo día, sin decirlo. Lo que de verdad no se
    puede usar (un fin anterior al inicio) se deja fuera y se avisa. Pura."""
    crudo = str(actividad.get("inicio") or "").replace(" ", "T")
    fin_crudo = str(actividad.get("fin") or "").replace(" ", "T")
    dia, con_hora = crudo[:10], "T" in crudo
    todo = bool(actividad.get("todo_el_dia")) or not con_hora
    inicio = crudo if con_hora else f"{dia}T00:00:00"
    avisos: list[str] = []
    if not fin_crudo:
        return inicio, None, todo, avisos
    fin_dia, fin_con_hora = fin_crudo[:10], "T" in fin_crudo
    if fin_dia < dia or (fin_dia == dia and not todo and fin_con_hora and fin_crudo[:16] < crudo[:16]):
        avisos.append(f"El fin que trae la respuesta ({fin_crudo.replace('T', ' ')[:16]}) es anterior al inicio: no se usó.")
        return inicio, None, todo, avisos
    if not todo and not fin_con_hora:
        if fin_dia == dia:
            return inicio, None, False, avisos   # el mismo día y sin hora de fin: solo se sabe cuándo empieza
        # Varios días con hora de inicio y sin hora de fin: es un periodo; la hora no se inventa, se dice.
        avisos.append(f"Dura varios días y no dice a qué hora termina: se agenda todo el día (empieza a las {crudo[11:16]}).")
        todo = True
    if todo:
        return f"{dia}T00:00:00", (f"{fin_dia}T00:00:00" if fin_dia > dia else None), True, avisos
    return inicio, fin_crudo, False, avisos


_SIN_SENTIDO = {"n", "no", "nro", "num", "numero", "o", "de", "del", "la", "oficio", "carta", "circular", "multiple", "memorando",
                "informe", "documento", "resolucion", "cedula", "notificacion"}


def mismo_documento(a: str, b: str) -> bool:
    """¿Es el mismo número de documento? «Oficio Circular N° 011-2026-2027-ABC-OM/CR» = «011-2026-2027-ABC-OM/CR», pero
    no «004-2026-2027-DEGRL-DGSE-OM-CR» (mismo número y año, otra oficina). Se comparan las piezas del número, sin el
    nombre del documento ni los ceros de la izquierda. Con esto se vincula SOLO: ante la duda, no. Pura."""
    def piezas(t: str) -> tuple[str, ...]:
        crudas = re.findall(r"[a-z0-9]+", _sin_tildes(t or "").lower())
        return tuple(p.lstrip("0") or "0" if p.isdigit() else p for p in crudas if p not in _SIN_SENTIDO)

    x, y = piezas(a), piezas(b)
    return bool(x) and x == y and any(p.isdigit() for p in x) and len(x) >= 2


# --- volver a pegar sobre lo que ya está ----------------------------------------------------


# Lo que se compara al volver a pegar, en el orden en que se lee la ficha. La clave de cada fila es
# la que marca la persona; los campos del cuerpo que toca van en `valores`.
ETIQUETAS_PEGADO = {
    "titulo": "Qué",
    "cuando": "Fecha y hora",
    "tipo": "Tipo",
    "lugar": "Lugar",
    "modalidad": "Modalidad",
    "enlace": "Enlace",
    "responsable": "Responsable de organizarlo",
    "participantes": "Quién va",
    "descripcion": "Notas",
}


def cuerpo_de_evento(e: dict) -> dict:
    """El evento ya serializado → el cuerpo con que se vuelve a guardar (`PUT /eventos/{id}`), tal
    como está hoy. Se reenvía TODO: lo que no viaja se borra."""
    return {
        "titulo": e.get("titulo") or "",
        "descripcion": e.get("descripcion") or "",
        "tipo": e.get("tipo") or "otro",
        "estado": e.get("estado") or "confirmado",
        "inicio": e.get("inicio"),
        "fin": e.get("fin"),
        "todo_el_dia": bool(e.get("todo_el_dia")),
        "lugar": e.get("lugar") or "",
        "modalidad": e.get("modalidad") or "presencial",
        "enlace": e.get("enlace") or "",
        "recurrencia": e.get("recurrencia"),
        "responsable_id": e.get("responsable_id"),
        "participantes": [{"usuario_id": p.get("usuario_id"), "persona_id": p.get("persona_id"),
                           "nombre": p.get("nombre") or "", "rol": p.get("rol") or "acompana",
                           "confirmado": bool(p.get("confirmado"))}
                          for p in e.get("participantes") or []],
        "vinculos": [v["id"] if isinstance(v, dict) else v for v in e.get("vinculos") or []],
        "version": e.get("version"),
        "recordatorio_minutos": e.get("recordatorio_minutos"),
        "recordatorios": e.get("recordatorios"),
    }


def _clave_de_participante(p: dict) -> str:
    return (f"u:{p.get('usuario_id')}" if p.get("usuario_id")
            else f"p:{p.get('persona_id')}" if p.get("persona_id")
            else f"n:{(p.get('nombre') or '').strip().lower()}")


def _dia_en_palabras(iso: str) -> str:
    """«lun 25/01/2027»; lo que no es una fecha, tal cual."""
    try:
        d = date.fromisoformat(iso[:10])
    except ValueError:
        return iso
    return f"{('lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom')[d.weekday()]} {d:%d/%m/%Y}"


def _cuando_en_palabras(inicio: str | None, fin: str | None, todo_el_dia: bool) -> str:
    """«jue 10/12/2026 10:00 a 11:00», «jue 10/12/2026 · todo el día» o «lun 25/01/2027 a vie 29/01/2027 · todo el día», para
    leer el antes y el después (y compararlos: dos momentos distintos nunca se leen iguales)."""
    if not inicio:
        return ""
    dia, hora = inicio[:10], inicio[11:16]
    # El periodo entero (2026-12-31): sin su último día, «25» y «25 al 29» se leían iguales y no se proponía el cambio.
    ultimo = _dia_en_palabras(fin) if fin and fin[:10] > dia else ""
    if todo_el_dia:
        return _dia_en_palabras(dia) + (f" a {ultimo}" if ultimo else "") + " · todo el día"
    cierre = f"{ultimo} {fin[11:16]}".strip() if fin and len(fin) >= 16 else ""
    return f"{_dia_en_palabras(dia)} {hora}" + (f" a {cierre}" if cierre else "")


def cambios_de_pegado(actual: dict, propuesto: dict) -> list[dict]:
    """Qué cambiaría en el evento QUE YA ESTÁ si se aplicara lo que trae el prompt (2026-12-08,
    Edison: «cuando agendo por segunda vez usando el resultado del prompt, debe actualizarse la
    información de la agenda existente, o crear nuevo si no había»). Antes, volver a pegar la misma
    actividad solo la vinculaba: si la citación traía otra hora, otra sala o la lista de quiénes
    entran, eso se perdía.

    Una fila por cosa que cambia, con el valor de hoy y el propuesto en palabras, los campos del
    cuerpo que toca y, cuando hay que pensarlo dos veces, el `aviso` que lo dice (una fila con aviso
    no se marca sola). Lo vacío del prompt NUNCA borra lo que ya está, y el `tipo` y la `modalidad`
    solo se proponen cuando el prompt dice algo distinto de su valor por omisión (que es lo que
    pone cuando el documento no lo dice). El ESTADO no se toca: confirmar o descartar es una
    decisión de la persona, no del texto pegado. Pura."""
    cambios: list[dict] = []

    def poner(clave: str, ahora: str, sera: str, valores: dict, aviso: str = "", etiqueta: str = "") -> None:
        cambios.append({"clave": clave, "etiqueta": etiqueta or ETIQUETAS_PEGADO.get(clave, clave),
                        "ahora": ahora, "propuesto": sera, "valores": valores, "aviso": aviso})

    for clave in ("titulo", "lugar", "enlace"):
        nuevo = (propuesto.get(clave) or "").strip()
        viejo = (actual.get(clave) or "").strip()
        if nuevo and nuevo != viejo:
            poner(clave, viejo, nuevo, {clave: nuevo})

    # Las NOTAS se AÑADEN, no se reemplazan (2026-12-08): la descripción de una actividad detectada dice de
    # qué documento salió y qué pedía; el prompt trae lo suyo (quién convoca, cómo se confirma). Pisar una con
    # otra pierde el rastro, así que la nueva se pega debajo, y solo si no estaba ya: volver a pegar el mismo
    # texto no repite nada.
    nota = (propuesto.get("descripcion") or "").strip()
    vieja = (actual.get("descripcion") or "").strip()
    if nota and nota not in vieja:
        poner("descripcion", "", nota, {"descripcion": f"{vieja}\n\n{nota}".strip() if vieja else nota},
              etiqueta="Notas (se añaden a las de hoy)" if vieja else "Notas")

    # Sin fin en el prompt se conserva lo que dura hoy (una sesión que se mueve de las 10:00 a las 15:00 sigue durando
    # tres horas; una semana que se corre sigue siendo una semana): lo vacío del prompt nunca acorta lo que ya está.
    todo = bool(propuesto.get("todo_el_dia"))
    fin = propuesto.get("fin")
    if not fin and actual.get("fin") and actual.get("inicio") and propuesto.get("inicio") and todo == bool(actual.get("todo_el_dia")):
        try:
            dura = datetime.fromisoformat(actual["fin"]) - datetime.fromisoformat(actual["inicio"])
            fin = (datetime.fromisoformat(propuesto["inicio"]) + dura).isoformat()
        except ValueError:
            fin = None
    ahora_cuando = _cuando_en_palabras(actual.get("inicio"), actual.get("fin"), bool(actual.get("todo_el_dia")))
    sera_cuando = _cuando_en_palabras(propuesto.get("inicio"), fin, todo)
    if sera_cuando and sera_cuando != ahora_cuando:
        # Una SERIE se guarda entera: cambiarle la fecha mueve todas sus sesiones, no la de ese día. Se dice y
        # se deja sin marcar; una fecha suelta de la serie se corrige en su ficha, no desde aquí.
        aviso = "se repite: cambiar la fecha movería toda la serie" if actual.get("recurrencia") else ""
        poner("cuando", ahora_cuando, sera_cuando, {"inicio": propuesto.get("inicio"), "fin": fin, "todo_el_dia": todo}, aviso)

    for clave, omision, nombres in (("tipo", "otro", TIPOS), ("modalidad", "presencial", MODALIDADES)):
        nuevo = (propuesto.get(clave) or "").strip()
        viejo = (actual.get(clave) or "").strip()
        if nuevo and nuevo != omision and nuevo != viejo:
            poner(clave, nombres.get(viejo, viejo), nombres.get(nuevo, nuevo), {clave: nuevo})

    if propuesto.get("responsable_id") and propuesto["responsable_id"] != actual.get("responsable_id"):
        nombre = next((p.get("nombre", "") for p in propuesto.get("participantes") or []
                       if p.get("usuario_id") == propuesto["responsable_id"]), "")
        poner("responsable", actual.get("responsable") or "", nombre or f"#{propuesto['responsable_id']}",
              {"responsable_id": propuesto["responsable_id"]})

    de_hoy = {_clave_de_participante(p) for p in actual.get("participantes") or []}
    faltan = [p for p in propuesto.get("participantes") or [] if _clave_de_participante(p) not in de_hoy]
    if faltan:
        unidos = [{"usuario_id": p.get("usuario_id"), "persona_id": p.get("persona_id"), "nombre": p.get("nombre") or "",
                   "rol": p.get("rol") or "acompana", "confirmado": bool(p.get("confirmado"))}
                  for p in list(actual.get("participantes") or []) + faltan]
        poner("participantes", ", ".join(p.get("nombre", "") for p in actual.get("participantes") or []) or "—",
              ", ".join(p.get("nombre", "") for p in unidos), {"participantes": unidos})

    orden = list(ETIQUETAS_PEGADO)
    cambios.sort(key=lambda c: orden.index(c["clave"]) if c["clave"] in orden else len(orden))
    return cambios


# --- recurrencia ---------------------------------------------------------------------------


FRECUENCIAS = ("diaria", "semanal", "mensual", "anual")
INTERVALO_MAXIMO = 99
VECES_MAXIMO = 999


def limpiar_recurrencia(r) -> dict | None:
    """Normaliza la recurrencia que llega del cliente; None si no hay o no es válida.

    Desde el 2026-11-09 (Edison: «“Se repite” debe darme más opciones»), además de la semanal:
    «diaria» cada N días; «laborables» (se guarda como semanal de lunes a viernes); «mensual» el
    mismo día del mes (`modo` «dia»; el 31 cae el último día de los meses cortos) o en una posición
    (`modo` «posicion», `posicion` 1 a 4 o -1 = el último: «el segundo martes», «el último viernes»);
    «anual» el mismo día cada N años (el 29 de febrero, el 28 en los años comunes). Termina en
    `hasta` (fecha) o tras `veces` repeticiones (cuentan también las fechas omitidas, como en RFC 5545).
    """
    if not isinstance(r, dict):
        return None
    frecuencia = str(r.get("frecuencia") or "").lower()
    if frecuencia == "laborables":
        r = {**r, "dias": [0, 1, 2, 3, 4], "intervalo": 1}
        frecuencia = "semanal"
    if frecuencia not in FRECUENCIAS:
        return None
    try:
        intervalo = max(1, min(INTERVALO_MAXIMO, int(r.get("intervalo") or 1)))
    except (TypeError, ValueError):
        intervalo = 1
    if frecuencia == "diaria":
        dias = list(range(7))
    elif frecuencia == "semanal":
        dias = sorted({int(d) for d in (r.get("dias") or []) if str(d).lstrip("-").isdigit() and 0 <= int(d) <= 6})
    else:
        dias = []
    hasta = str(r.get("hasta") or "")[:10]
    try:
        hasta = date.fromisoformat(hasta).isoformat() if hasta else None
    except ValueError:
        hasta = None
    salida: dict = {"frecuencia": frecuencia, "intervalo": intervalo, "dias": dias, "hasta": hasta}
    try:
        veces = int(r.get("veces") or 0)
    except (TypeError, ValueError):
        veces = 0
    if veces > 0:
        salida["veces"] = min(veces, VECES_MAXIMO)
    if frecuencia == "mensual":
        modo = "posicion" if str(r.get("modo") or "") == "posicion" else "dia"
        salida["modo"] = modo
        if modo == "posicion":
            try:
                posicion = int(r.get("posicion") or 0)
            except (TypeError, ValueError):
                posicion = 0
            salida["posicion"] = posicion if posicion in (1, 2, 3, 4, -1) else None
    return salida


def posicion_en_el_mes(dia: date) -> int:
    """Qué número de su día de la semana es `dia` en su mes: 1 a 4, o -1 si es el último (pura)."""
    if (dia + timedelta(days=7)).month != dia.month:
        return -1
    return (dia.day - 1) // 7 + 1


def _ultimo_dia(anio: int, mes: int) -> int:
    siguiente = date(anio + (mes == 12), mes % 12 + 1, 1)
    return (siguiente - timedelta(days=1)).day


def _dia_en_posicion(anio: int, mes: int, dia_semana: int, posicion: int) -> date:
    if posicion == -1:
        d = date(anio, mes, _ultimo_dia(anio, mes))
        return d - timedelta(days=(d.weekday() - dia_semana) % 7)
    primero = date(anio, mes, 1)
    d = primero + timedelta(days=(dia_semana - primero.weekday()) % 7)
    return d + timedelta(weeks=posicion - 1)


def _fecha_k(r: dict, inicio: date, k: int) -> date:
    """La k-ésima fecha de una serie diaria, mensual o anual (k = 0 es la primera vuelta)."""
    n = r["intervalo"] * k
    if r["frecuencia"] == "diaria":
        return inicio + timedelta(days=n)
    if r["frecuencia"] == "anual":
        anio = inicio.year + n
        return date(anio, inicio.month, min(inicio.day, _ultimo_dia(anio, inicio.month)))
    total = inicio.month - 1 + n
    anio, mes = inicio.year + total // 12, total % 12 + 1
    if r.get("modo") == "posicion":
        return _dia_en_posicion(anio, mes, inicio.weekday(), r.get("posicion") or posicion_en_el_mes(inicio))
    return date(anio, mes, min(inicio.day, _ultimo_dia(anio, mes)))


def _vuelta_inicial(r: dict, inicio: date, desde: date) -> int:
    """Una vuelta k anterior a `desde` (para no recorrer la serie desde su inicio). Con `veces`, la 0."""
    if r.get("veces") or desde <= inicio:
        return 0
    if r["frecuencia"] == "diaria":
        return max(0, (desde - inicio).days // r["intervalo"] - 1)
    meses = (desde.year - inicio.year) * 12 + desde.month - inicio.month
    if r["frecuencia"] == "anual":
        return max(0, (meses // 12) // r["intervalo"] - 1)
    return max(0, meses // r["intervalo"] - 1)


def ocurrencias(
    inicio: datetime,
    fin: datetime | None,
    recurrencia: dict | None,
    excepciones: list[str] | None,
    desde: datetime,
    hasta: datetime,
    tz: tzinfo,
) -> list[tuple[datetime, datetime | None]]:
    """Las ocurrencias (inicio, fin) que tocan la ventana [desde, hasta). Un evento único
    devuelve 0 o 1. Las fechas de `excepciones` (inicio local, ISO) se saltan."""
    duracion = (fin - inicio) if fin is not None else None
    fin_efectivo = lambda i: i + (duracion if duracion is not None else DURACION_POR_OMISION)  # noqa: E731
    excluidas = set(excepciones or [])
    if not recurrencia:
        if inicio < hasta and fin_efectivo(inicio) > desde and inicio.astimezone(tz).date().isoformat() not in excluidas:
            return [(inicio, fin)]
        return []
    r = limpiar_recurrencia(recurrencia)
    if r is None:
        return ocurrencias(inicio, fin, None, excepciones, desde, hasta, tz)
    local = inicio.astimezone(tz)
    hora = local.timetz().replace(tzinfo=None)
    tope = date.fromisoformat(r["hasta"]) if r["hasta"] else None
    veces = r.get("veces") or 0
    desde_local = (desde - (duracion or DURACION_POR_OMISION)).astimezone(tz).date()
    salida: list[tuple[datetime, datetime | None]] = []

    def tomar(dia: date) -> None:
        if dia.isoformat() in excluidas:
            return
        i = datetime.combine(dia, hora, tz)
        if i < hasta and fin_efectivo(i) > desde:
            salida.append((i, i + duracion if duracion is not None else None))

    if r["frecuencia"] in ("diaria", "mensual", "anual"):
        k = _vuelta_inicial(r, local.date(), desde_local)
        contadas = 0
        while len(salida) < MAX_OCURRENCIAS:
            dia = _fecha_k(r, local.date(), k)
            k += 1
            if dia < local.date():
                continue
            if (tope and dia > tope) or datetime.combine(dia, time(0), tz) >= hasta:
                break
            contadas += 1
            if veces and contadas > veces:
                break
            tomar(dia)
        return salida

    dias = r["dias"] or [local.weekday()]
    intervalo = r["intervalo"]
    lunes = local.date() - timedelta(days=local.weekday())
    semana = 0 if veces else max(0, (desde_local - lunes).days // 7 - 1)
    semana -= semana % intervalo
    contadas = 0
    while len(salida) < MAX_OCURRENCIAS:
        base = lunes + timedelta(weeks=semana)
        if tope and base > tope:
            break
        if datetime.combine(base, time(0), tz) >= hasta:
            break
        for d in dias:
            dia = base + timedelta(days=d)
            if dia < local.date() or (tope and dia > tope):
                continue
            contadas += 1
            if veces and contadas > veces:
                return salida
            tomar(dia)
        semana += intervalo
    return salida


def describir_recurrencia(recurrencia: dict | None, inicio_local: datetime) -> str:
    """En palabras, para la tarjeta del chat y la ficha: «Cada semana: lun y mié, hasta el 15/12/2026» (pura)."""
    r = limpiar_recurrencia(recurrencia)
    if not r:
        return ""
    n = r["intervalo"]
    f = r["frecuencia"]
    if f == "diaria":
        texto = "Todos los días" if n == 1 else f"Cada {n} días"
    elif f == "semanal":
        dias = r["dias"] or [inicio_local.weekday()]
        if dias == [0, 1, 2, 3, 4] and n == 1:
            texto = "De lunes a viernes"
        else:
            nombres = [_DIAS_CORTOS[d] for d in dias]
            lista = nombres[0] if len(nombres) == 1 else ", ".join(nombres[:-1]) + " y " + nombres[-1]
            texto = ("Cada semana" if n == 1 else "Cada dos semanas" if n == 2 else f"Cada {n} semanas") + f": {lista}"
    elif f == "mensual":
        cada = "Cada mes" if n == 1 else f"Cada {n} meses"
        if r.get("modo") == "posicion":
            pos = r.get("posicion") or posicion_en_el_mes(inicio_local.date())
            texto = f"{cada}, el {_ORDINALES[pos]} {_DIAS_LARGOS[inicio_local.weekday()]}"
        else:
            texto = f"{cada}, el día {inicio_local.day}"
    else:
        texto = ("Cada año" if n == 1 else f"Cada {n} años") + f", el {inicio_local.day} de {_MESES[inicio_local.month - 1]}"
    if r.get("veces"):
        texto += f", {r['veces']} veces"
    elif r["hasta"]:
        texto += ", hasta el " + date.fromisoformat(r["hasta"]).strftime("%d/%m/%Y")
    return texto


_DIAS_CORTOS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
_DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
_ORDINALES = {1: "primer", 2: "segundo", 3: "tercer", 4: "cuarto", -1: "último"}
_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


# --- recordatorios (varios, también en las series; 2026-11-09) ----------------------------------

# Minutos antes del inicio con que se avisa un evento si no fija los suyos (2026-10-12; antes en tareas.py).
MINUTOS_RECORDATORIO = {"pleno": 120, "comision": 120, "semana_representacion": 180, "medio": 60, "externa": 90, "despacho": 30, "otro": 60}
# Un evento de todo el día se avisa la víspera a esta hora local (por omisión); con recordatorios propios, se cuentan
# desde las 08:00 del día («A la hora» = 08:00; «Un día antes» = 08:00 de la víspera).
HORA_AVISO_TODO_EL_DIA = 18
HORA_DEL_DIA_COMPLETO = 8
# Lo que ofrece la ficha (minutos): a la hora, 5, 10, 15 y 30 min, 1, 2 y 3 h, 1 y 2 días, una semana.
OPCIONES_RECORDATORIO = (0, 5, 10, 15, 30, 60, 120, 180, 1440, 2880, 10080)
MAX_MINUTOS_RECORDATORIO = 4 * 7 * 1440


def limpiar_recordatorios(valores) -> list[int] | None:
    """Minutos válidos, sin repetidos, del más lejano al más cercano; None si no es una lista (pura)."""
    if not isinstance(valores, (list, tuple)):
        return None
    limpios = set()
    for v in valores:
        try:
            n = int(v)
        except (TypeError, ValueError):
            continue
        if 0 <= n <= MAX_MINUTOS_RECORDATORIO:
            limpios.add(n)
    return sorted(limpios, reverse=True)


def recordatorios_de(lista: list | None, minutos_viejo: int | None) -> list[int] | None:
    """Los recordatorios que valen: la lista propia; si no hay, el campo viejo (0 = ninguno); None = los del tipo."""
    if lista is not None:
        return limpiar_recordatorios(lista) or []
    if minutos_viejo is None:
        return None
    return [] if minutos_viejo == 0 else [minutos_viejo]


def momentos_de_aviso(inicio: datetime, todo_el_dia: bool, tipo: str, lista: list[int] | None, tz) -> list[tuple[int, datetime]]:
    """Cuándo toca avisar una ocurrencia: [(minutos, momento)], del más temprano al más tardío. `lista` None = el
    del tipo (un evento de todo el día, la víspera a las 18:00; se marca con minutos -1); [] = ninguno (pura)."""
    if lista is None:
        if todo_el_dia:
            dia = inicio.astimezone(tz).date() - timedelta(days=1)
            return [(-1, datetime.combine(dia, time(HORA_AVISO_TODO_EL_DIA), tz))]
        m = MINUTOS_RECORDATORIO.get(tipo, 60)
        return [(m, inicio - timedelta(minutes=m))]
    base = datetime.combine(inicio.astimezone(tz).date(), time(HORA_DEL_DIA_COMPLETO), tz) if todo_el_dia else inicio
    return sorted(((m, base - timedelta(minutes=m)) for m in lista), key=lambda x: x[1])


def recordatorio_que_toca(momentos: list[tuple[int, datetime]], inicio: datetime, avisados: set[str], ahora: datetime,
                          gracia: timedelta = timedelta(hours=1)) -> tuple[tuple[int, datetime] | None, list[str]]:
    """De los recordatorios de UNA ocurrencia, el que toca mandar ahora y las claves que quedan avisadas. Si varios ya
    vencieron sin avisarse (el evento se creó tarde, la API estuvo caída), solo se manda el más reciente: los demás se
    dan por avisados, para no llenar el tema de avisos viejos. Nada si la ocurrencia empezó hace más de `gracia` (pura)."""
    if inicio < ahora - gracia:
        return None, []
    clave = lambda m: f"{inicio.isoformat()}|{m}"  # noqa: E731
    vencidos = [(m, t) for m, t in momentos if t <= ahora and clave(m) not in avisados]
    if not vencidos:
        return None, []
    return vencidos[-1], [clave(m) for m, _ in vencidos]


def describir_recordatorio(minutos: int) -> str:
    """«2 h antes», «1 día antes», «a la hora» (pura)."""
    if minutos <= 0:
        return "a la hora"
    if minutos % 10080 == 0:
        n = minutos // 10080
        return "1 semana antes" if n == 1 else f"{n} semanas antes"
    if minutos % 1440 == 0:
        n = minutos // 1440
        return "1 día antes" if n == 1 else f"{n} días antes"
    if minutos % 60 == 0:
        return f"{minutos // 60} h antes"
    return f"{minutos} min antes"


# --- choques -------------------------------------------------------------------------------


def choques(ocs: list[dict]) -> list[dict]:
    """Pares de ocurrencias que se superponen. Cada ocurrencia: {clave, id, titulo, tipo,
    estado, inicio, fin, todo_el_dia, participantes: set[str]}. No cuentan las de todo el
    día ni las suspendidas o canceladas, ni dos ocurrencias del mismo evento. Gravedad «alta»
    si comparten participante o si ambas son pleno o comisión (el titular no puede estar en
    dos); «media» en otro caso (simultáneas en la agenda de la entidad)."""
    activas = [o for o in ocs if not o.get("todo_el_dia") and o.get("estado") not in INACTIVOS]
    activas.sort(key=lambda o: o["inicio"])
    salida = []
    for i, a in enumerate(activas):
        fin_a = a.get("fin") or a["inicio"] + DURACION_POR_OMISION
        for b in activas[i + 1:]:
            if b["inicio"] >= fin_a:
                break
            if a["id"] == b["id"]:
                continue
            fin_b = b.get("fin") or b["inicio"] + DURACION_POR_OMISION
            if b["inicio"] < fin_a and a["inicio"] < fin_b:
                comunes = sorted(set(a.get("participantes") or ()) & set(b.get("participantes") or ()))
                oficiales = a.get("tipo") in TIPOS_OFICIALES and b.get("tipo") in TIPOS_OFICIALES
                salida.append({
                    "a": a["clave"], "b": b["clave"],
                    "titulo_a": a.get("titulo", ""), "titulo_b": b.get("titulo", ""),
                    "desde": max(a["inicio"], b["inicio"]), "hasta": min(fin_a, fin_b),
                    "comparten": comunes,
                    "gravedad": "alta" if comunes or oficiales else "media",
                })
    return salida


def claves_en_choque(propuestas: list[dict], confirmadas: list[dict]) -> set[str]:
    """Las claves de las `propuestas` (por confirmar) que se superponen con algo confirmado o entre ellas (2026-11-24).
    Recibe ocurrencias serializadas (inicio y fin en ISO). Pura."""
    def una(o: dict) -> dict:
        return {"clave": o["clave"], "id": o["id"], "titulo": o.get("titulo", ""), "tipo": o.get("tipo"), "estado": o.get("estado"),
                "inicio": datetime.fromisoformat(o["inicio"]), "fin": datetime.fromisoformat(o["fin"]) if o.get("fin") else None,
                "todo_el_dia": o.get("todo_el_dia")}

    propias = {o["clave"] for o in propuestas}
    if not propias:
        return set()
    cruces = choques([una(o) for o in [*propuestas, *confirmadas]])
    return {k for c in cruces for k in (c["a"], c["b"]) if k in propias}


# --- ICS: exportar -------------------------------------------------------------------------


def _escapar(texto: str) -> str:
    return (
        (texto or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
        .replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "")
    )


def _plegar(linea: str) -> str:
    """Líneas de 75 octetos como mucho (RFC 5545 §3.1), sin partir un carácter UTF-8."""
    salida, actual, largo = [], "", 0
    for c in linea:
        n = len(c.encode("utf-8"))
        if largo + n > (75 if not salida else 74):
            salida.append(actual)
            actual, largo = "", 0
        actual += c
        largo += n
    salida.append(actual)
    return "\r\n ".join(salida)


def _utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _rrule(r: dict, inicio_local: datetime, tz: tzinfo) -> str:
    f = r.get("frecuencia")
    intervalo = f"INTERVAL={r.get('intervalo') or 1}"
    if f == "diaria":
        partes = ["FREQ=DAILY", intervalo]
    elif f == "mensual":
        if r.get("modo") == "posicion":
            pos = r.get("posicion") or posicion_en_el_mes(inicio_local.date())
            partes = ["FREQ=MONTHLY", intervalo, f"BYDAY={pos}{_DIAS_ICS[inicio_local.weekday()]}"]
        elif inicio_local.day > 28:
            # «el 31» cae el último día de los meses cortos (no se los salta, como haría BYMONTHDAY=31).
            partes = ["FREQ=MONTHLY", intervalo, f"BYMONTHDAY={','.join(str(d) for d in range(28, inicio_local.day + 1))}", "BYSETPOS=-1"]
        else:
            partes = ["FREQ=MONTHLY", intervalo, f"BYMONTHDAY={inicio_local.day}"]
    elif f == "anual":
        partes = ["FREQ=YEARLY", intervalo]
    else:
        dias = r.get("dias") or [inicio_local.weekday()]
        partes = ["FREQ=WEEKLY", intervalo, "BYDAY=" + ",".join(_DIAS_ICS[d] for d in dias), "WKST=MO"]
    if r.get("veces"):
        partes.append(f"COUNT={r['veces']}")
    elif r.get("hasta"):
        partes.append("UNTIL=" + _utc(datetime.combine(date.fromisoformat(r["hasta"]), time(23, 59, 59), tz)))
    return ";".join(partes)


def exportar_ics(eventos: list[dict], nombre: str, tz: tzinfo, ahora: datetime, dominio: str = "qillqa") -> str:
    """Calendario ICS. Cada evento: {uid, titulo, descripcion, lugar, enlace, inicio, fin,
    todo_el_dia, recurrencia, excepciones, estado, tipo, actualizado}."""
    zona = getattr(tz, "key", "UTC")
    lineas = [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Qillqa//Tareas y Agenda//ES", "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH", f"X-WR-CALNAME:{_escapar(nombre)}", f"X-WR-TIMEZONE:{zona}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT30M", "X-PUBLISHED-TTL:PT30M",
    ]
    for e in eventos:
        inicio: datetime = e["inicio"]
        fin: datetime | None = e.get("fin")
        local = inicio.astimezone(tz)
        lineas += ["BEGIN:VEVENT", f"UID:{e['uid']}@{dominio}", f"DTSTAMP:{_utc(e.get('actualizado') or ahora)}"]
        if e.get("todo_el_dia"):
            dia_fin = (fin.astimezone(tz).date() if fin else local.date()) + timedelta(days=1)
            if dia_fin <= local.date():
                dia_fin = local.date() + timedelta(days=1)
            lineas += [f"DTSTART;VALUE=DATE:{local.strftime('%Y%m%d')}", f"DTEND;VALUE=DATE:{dia_fin.strftime('%Y%m%d')}"]
        else:
            lineas += [f"DTSTART:{_utc(inicio)}", f"DTEND:{_utc(fin or inicio + DURACION_POR_OMISION)}"]
        r = limpiar_recurrencia(e.get("recurrencia"))
        if r:
            lineas.append("RRULE:" + _rrule(r, local, tz))
            for f in e.get("excepciones") or []:
                try:
                    d = date.fromisoformat(f)
                except ValueError:
                    continue
                if e.get("todo_el_dia"):
                    lineas.append(f"EXDATE;VALUE=DATE:{d.strftime('%Y%m%d')}")
                else:
                    lineas.append("EXDATE:" + _utc(datetime.combine(d, local.timetz().replace(tzinfo=None), tz)))
        lineas.append("SUMMARY:" + _escapar(e.get("titulo") or ""))
        descripcion = e.get("descripcion") or ""
        if e.get("enlace"):
            descripcion = f"{descripcion}\n\nEnlace: {e['enlace']}".strip()
        if descripcion:
            lineas.append("DESCRIPTION:" + _escapar(descripcion))
        if e.get("lugar"):
            lineas.append("LOCATION:" + _escapar(e["lugar"]))
        if e.get("enlace"):
            lineas.append("URL:" + e["enlace"].replace("\n", ""))
        if e.get("tipo"):
            lineas.append("CATEGORIES:" + _escapar(TIPOS.get(e["tipo"], e["tipo"])))
        estado = e.get("estado") or "confirmado"
        lineas.append("STATUS:" + ("CANCELLED" if estado in INACTIVOS else "TENTATIVE" if estado == "propuesto" else "CONFIRMED"))
        lineas.append("END:VEVENT")
    lineas.append("END:VCALENDAR")
    return "\r\n".join(_plegar(x) for x in lineas) + "\r\n"


# --- ICS: importar -------------------------------------------------------------------------


def _desplegar(texto: str) -> list[str]:
    lineas: list[str] = []
    for crudo in texto.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if crudo[:1] in (" ", "\t") and lineas:
            lineas[-1] += crudo[1:]
        elif crudo:
            lineas.append(crudo)
    return lineas


def _desescapar(v: str) -> str:
    return re.sub(r"\\([\\;,nN])", lambda m: "\n" if m.group(1) in "nN" else m.group(1), v)


def _propiedad(linea: str) -> tuple[str, dict, str]:
    # NOMBRE;PARAM=VALOR;PARAM2="V":valor — los dos puntos de un parámetro entre comillas no cuentan.
    entre, corte = False, -1
    for i, c in enumerate(linea):
        if c == '"':
            entre = not entre
        elif c == ":" and not entre:
            corte = i
            break
    if corte < 0:
        return linea.upper(), {}, ""
    cabeza, valor = linea[:corte], linea[corte + 1:]
    partes = cabeza.split(";")
    params = {}
    for p in partes[1:]:
        if "=" in p:
            k, v = p.split("=", 1)
            params[k.upper()] = v.strip('"')
    return partes[0].upper(), params, valor


def _fecha_ics(valor: str, params: dict, tz: tzinfo) -> tuple[datetime, bool]:
    """(momento con zona, es_fecha_sola)."""
    v = valor.strip()
    if params.get("VALUE", "").upper() == "DATE" or re.fullmatch(r"\d{8}", v):
        d = datetime.strptime(v[:8], "%Y%m%d").date()
        return datetime.combine(d, time(0), tz), True
    if v.endswith("Z"):
        return datetime.strptime(v[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc), False
    zona: tzinfo = tz
    if params.get("TZID"):
        try:
            zona = ZoneInfo(params["TZID"])
        except Exception:  # zona de Windows u otra desconocida: la de la entidad
            zona = tz
    return datetime.strptime(v[:15], "%Y%m%dT%H%M%S").replace(tzinfo=zona), False


def _duracion(v: str) -> timedelta | None:
    m = re.fullmatch(r"([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", v.strip())
    if not m:
        return None
    sem, d, h, mi, s = (int(x or 0) for x in m.groups()[1:])
    return timedelta(weeks=sem, days=d, hours=h, minutes=mi, seconds=s)


def _rrule_a_recurrencia(valor: str, inicio_local: datetime, tz: tzinfo) -> tuple[dict | None, str]:
    """RRULE → recurrencia. Devuelve (recurrencia, aviso)."""
    p = dict(x.split("=", 1) for x in valor.split(";") if "=" in x)
    frecuencia = p.get("FREQ", "").upper()
    try:
        intervalo = int(p.get("INTERVAL", "1") or 1)
    except ValueError:
        intervalo = 1
    r: dict
    if frecuencia == "DAILY":
        r = {"frecuencia": "diaria", "intervalo": intervalo}
    elif frecuencia == "WEEKLY":
        dias = sorted({_DIAS_ICS.index(d[-2:]) for d in p.get("BYDAY", "").split(",") if d[-2:] in _DIAS_ICS}) or [inicio_local.weekday()]
        r = {"frecuencia": "semanal", "intervalo": intervalo, "dias": dias}
    elif frecuencia == "MONTHLY":
        m = re.fullmatch(r"([+-]?\d)(MO|TU|WE|TH|FR|SA|SU)", p.get("BYDAY", "").strip())
        if m and int(m.group(1)) in (1, 2, 3, 4, -1):
            r = {"frecuencia": "mensual", "intervalo": intervalo, "modo": "posicion", "posicion": int(m.group(1))}
        elif not p.get("BYDAY"):
            r = {"frecuencia": "mensual", "intervalo": intervalo, "modo": "dia"}
        else:
            return None, f"Repetición «{valor}» no admitida: se importa solo la primera vez"
    elif frecuencia == "YEARLY":
        r = {"frecuencia": "anual", "intervalo": intervalo}
    else:
        return None, f"Repetición «{frecuencia or valor}» no admitida: se importa solo la primera vez"
    if p.get("UNTIL"):
        u, _ = _fecha_ics(p["UNTIL"], {}, tz)
        r["hasta"] = u.astimezone(tz).date().isoformat()
    elif p.get("COUNT"):
        r["veces"] = int(p["COUNT"])
    return limpiar_recurrencia(r), ""


def importar_ics(texto: str, tz: tzinfo) -> tuple[list[dict], list[str]]:
    """Eventos de un archivo ICS → (eventos, avisos). Cada evento: {externo_id, titulo,
    descripcion, lugar, enlace, inicio, fin, todo_el_dia, recurrencia, excepciones, estado}."""
    eventos: list[dict] = []
    avisos: list[str] = []
    actual: dict | None = None
    profundidad = 0  # VALARM y otros bloques dentro del VEVENT se ignoran
    for linea in _desplegar(texto):
        nombre, params, valor = _propiedad(linea)
        if nombre == "BEGIN" and valor.upper() == "VEVENT":
            actual, profundidad = {"excepciones": [], "params": {}}, 0
            continue
        if actual is None:
            continue
        if nombre == "BEGIN":
            profundidad += 1
            continue
        if nombre == "END" and valor.upper() != "VEVENT":
            profundidad = max(0, profundidad - 1)
            continue
        if nombre == "END":
            ev = _cerrar_evento(actual, tz, avisos)
            if ev:
                eventos.append(ev)
            actual = None
            continue
        if profundidad:
            continue
        if nombre == "EXDATE":
            actual["excepciones"] += [(v, params) for v in valor.split(",") if v]
        else:
            actual[nombre] = valor
            actual["params"][nombre] = params
    return eventos, avisos


def _cerrar_evento(a: dict, tz: tzinfo, avisos: list[str]) -> dict | None:
    if "DTSTART" not in a:
        avisos.append(f"Evento sin fecha de inicio omitido: {_desescapar(a.get('SUMMARY', ''))[:80]}")
        return None
    try:
        inicio, solo_fecha = _fecha_ics(a["DTSTART"], a["params"].get("DTSTART", {}), tz)
    except ValueError:
        avisos.append(f"Fecha ilegible omitida: {a['DTSTART']}")
        return None
    fin = None
    if a.get("DTEND"):
        try:
            fin, _ = _fecha_ics(a["DTEND"], a["params"].get("DTEND", {}), tz)
        except ValueError:
            fin = None
    elif a.get("DURATION"):
        d = _duracion(a["DURATION"])
        fin = inicio + d if d else None
    if solo_fecha and fin is not None:
        fin = fin - timedelta(days=1)  # en ICS el fin de un día completo es exclusivo
        if fin <= inicio:
            fin = None
    local = inicio.astimezone(tz)
    recurrencia = None
    if a.get("RRULE"):
        recurrencia, aviso = _rrule_a_recurrencia(a["RRULE"], local, tz)
        if aviso:
            avisos.append(f"{_desescapar(a.get('SUMMARY', ''))[:60]}: {aviso}")
    excepciones = []
    for v, params in a["excepciones"]:
        try:
            d, _ = _fecha_ics(v, params, tz)
            excepciones.append(d.astimezone(tz).date().isoformat())
        except ValueError:
            continue
    estado = {"CANCELLED": "cancelado", "TENTATIVE": "propuesto"}.get(a.get("STATUS", "").upper(), "confirmado")
    return {
        "externo_id": (a.get("UID") or "").strip()[:300],
        "titulo": _desescapar(a.get("SUMMARY", "")).strip()[:300] or "(sin título)",
        "descripcion": _desescapar(a.get("DESCRIPTION", "")).strip(),
        "lugar": _desescapar(a.get("LOCATION", "")).strip()[:300],
        "enlace": (a.get("URL") or "").strip(),
        "inicio": inicio,
        "fin": fin,
        "todo_el_dia": solo_fecha,
        "recurrencia": recurrencia,
        "excepciones": excepciones,
        "estado": estado,
    }


# --- El evento como actividad de otro módulo (2026-11-09; la Semana de representación y la rendición) -----------------
#
# Edison: «el nombre, la hora, el lugar y demás datos de una actividad se editan desde cualquiera de los tres módulos y el
# cambio se ve en los demás, como fórmulas vinculadas en Excel». La Agenda es el lugar de verdad de lo que la actividad
# comparte (título, día, horas, lugar y estado); la Semana guarda solo la referencia y lo suyo (sector, hallazgos,
# pedidos…). Estas dos funciones son la forma común de leer y de escribir esos campos.

CAMPOS_ACTIVIDAD = ("titulo", "fecha", "hora_inicio", "hora_fin", "lugar", "estado")


def ficha_actividad(e, tz: tzinfo, participantes: list[str] | None = None) -> dict:
    """El evento con los nombres de campo de una actividad de la Semana. Pura (`e` es un EventoAgenda o algo con sus
    atributos). `dias`: cuántos días ocupa (un evento de todo el día que cubre la semana entera la MARCA, no es una
    actividad); `serie`: se repite (una serie no se vuelve actividad sola)."""
    ini = e.inicio.astimezone(tz)
    fin = e.fin.astimezone(tz) if e.fin else None
    if e.todo_el_dia:
        dias = ((fin.date() - ini.date()).days + 1) if fin else 1
        hora_inicio = hora_fin = ""
    else:
        dias = ((fin.date() - ini.date()).days + 1) if fin else 1
        hora_inicio = ini.strftime("%H:%M")
        hora_fin = fin.strftime("%H:%M") if fin and fin.date() == ini.date() else ""
    return {"id": e.id, "titulo": e.titulo, "tipo": e.tipo, "tipo_nombre": TIPOS.get(e.tipo, e.tipo),
            "estado": e.estado, "estado_nombre": ESTADOS.get(e.estado, e.estado), "fecha": ini.date().isoformat(),
            "hora_inicio": hora_inicio, "hora_fin": hora_fin, "todo_el_dia": bool(e.todo_el_dia), "dias": max(1, dias),
            "lugar": e.lugar or "", "serie": bool(e.recurrencia), "participantes": list(participantes or []),
            "version": getattr(e, "version", 1)}


_HORA = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def momentos_de_actividad(actual: dict, campos: dict, tz: tzinfo) -> tuple[datetime, datetime | None, bool]:
    """(inicio, fin, todo_el_dia) del evento tras cambiar los campos de actividad que trae `campos` (fecha AAAA-MM-DD,
    hora_inicio y hora_fin HH:MM; vacío = sin hora). `actual` es su `ficha_actividad`. Lo que no viaja queda como estaba.
    Pura; ValueError con el motivo si algo no se lee o el fin queda antes del inicio."""
    fecha = str(campos.get("fecha") if "fecha" in campos else actual["fecha"])[:10]
    try:
        dia = date.fromisoformat(fecha)
    except ValueError as er:
        raise ValueError("La fecha va como AAAA-MM-DD.") from er
    hi = str((campos.get("hora_inicio") if "hora_inicio" in campos else actual["hora_inicio"]) or "")[:5]
    hf = str((campos.get("hora_fin") if "hora_fin" in campos else actual["hora_fin"]) or "")[:5]
    for h in (hi, hf):
        if h and not _HORA.match(h):
            raise ValueError("Las horas van como HH:MM.")
    if not hi:
        return datetime.combine(dia, time(0), tz), None, True
    inicio = datetime.combine(dia, time.fromisoformat(hi), tz)
    fin = datetime.combine(dia, time.fromisoformat(hf), tz) if hf else None
    if fin is not None and fin < inicio:
        raise ValueError("La hora de fin es anterior a la de inicio.")
    return inicio, fin, False
