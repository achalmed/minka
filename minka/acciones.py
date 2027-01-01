"""minka/acciones.py — lo que se HACE con una tarea o con un evento, en un solo lugar (2026-11-10).

Cada función es el cuerpo de un punto de entrada de `api_tareas.py` o de `api_agenda.py` sacado aquí para que lo usen los
dos caminos: la pantalla (la API, que traduce los rechazos a HTTP con `como_http`) y el contrato («tareas.v1» y
«agenda.v1» de `contrato.py`: el bot del chat y de Telegram). Así una tarea completada con una orden deja la misma
bitácora, los mismos avisos y los mismos eventos que completada desde la web, y respeta el mismo control de versión.

Los rechazos son excepciones propias, con el mensaje para la persona:

    Rechazo (ValueError)           el dato no vale o el estado no lo permite        → 422
    NoExiste (Rechazo)             la tarea o el evento no existe                   → 404
    Modificado (Rechazo)           otra persona guardó antes (control de versión)   → 409 {codigo, mensaje}
    SinPermiso (PermissionError)   la cuenta no puede escribir                      → 403

No importa las API (ellas lo importan a él): los `datos` se leen por sus atributos, sean el modelo de la API o cualquier
objeto con esos nombres. Quien actúa (`u`) es algo con `id`, `nombre_completo` y `rol`: el usuario de la sesión o el
que arma `autor` desde su id.
"""
from __future__ import annotations

import re

from contextlib import contextmanager
from datetime import datetime, time, timedelta
from types import SimpleNamespace

from fastapi import HTTPException
from sqlalchemy import and_, delete, func, or_, select, true, update
from tiqsi.modulo import opcional

from minka import agenda_detectada
from minka import agenda_reglas as ar
from minka import eventos as salida
from minka import tareas as svc
from minka import tareas_automaticas
from minka import tareas_reglas as reglas
from minka.modelos import EventoAgenda, EventoParticipante, Tarea, TareaComentario


class Rechazo(ValueError):
    """Lo pedido no procede; el mensaje es para la persona."""


class NoExiste(Rechazo):
    """La tarea o el evento no existe."""


class Modificado(Rechazo):
    """Otra persona guardó antes: se leyó una versión que ya no es la vigente."""

    def __init__(self, codigo: str, mensaje: str) -> None:
        super().__init__(mensaje)
        self.codigo = codigo


class SinPermiso(PermissionError):
    """La cuenta no puede hacerlo (no existe, no está activa o solo consulta)."""


@contextmanager
def como_http():
    """Para la API: los rechazos de aquí dentro salen con el código HTTP de siempre. Un error que no es un rechazo
    (un fallo del programa) no se toca."""
    try:
        yield
    except SinPermiso as e:
        raise HTTPException(403, str(e)) from None
    except Modificado as e:
        raise HTTPException(409, {"codigo": e.codigo, "mensaje": str(e)}) from None
    except NoExiste as e:
        raise HTTPException(404, str(e)) from None
    except Rechazo as e:
        raise HTTPException(422, str(e)) from None


# --- quién actúa -----------------------------------------------------------------------------------------------------


def puede_escribir(u) -> None:
    if u.rol == "invitado":
        raise SinPermiso("La cuenta de invitado solo puede consultar.")


async def autor(usuario_id: int | None, escribe: bool = True):
    """La cuenta que actúa por el contrato, con la forma que esperan las acciones (id, nombre_completo, rol).
    SinPermiso si no existe, no está activa o, con `escribe`, es de invitado."""
    c = await svc.identidad.cuenta(int(usuario_id)) if usuario_id else None
    if c is None or not c.get("activo"):
        raise SinPermiso("La cuenta que lo pide no existe o no está activa.")
    u = SimpleNamespace(id=c["id"], nombre_completo=c.get("nombre_completo") or c.get("usuario") or "", rol=c.get("rol") or "")
    if escribe:
        puede_escribir(u)
    return u


# --- tareas ----------------------------------------------------------------------------------------------------------


def validar_clase(clase: str | None) -> None:
    if clase and clase not in reglas.CLASES:
        raise Rechazo(f"Clase de tarea desconocida: {clase}.")


def validar_tarea(estado: str | None, prioridad: str | None) -> None:
    if estado is not None and estado not in reglas.ESTADOS:
        raise Rechazo(f"Estado desconocido: {estado}.")
    if prioridad is not None and prioridad not in reglas.PRIORIDADES:
        raise Rechazo(f"Prioridad desconocida: {prioridad}.")


def plazo(fecha: str | None, hora: str | None):
    """(vence_en, con_hora) desde «AAAA-MM-DD» y «HH:MM» (sin hora, el final de ese día)."""
    try:
        return reglas.plazo(fecha, hora, svc.zona())
    except ValueError:
        raise Rechazo("Fecha u hora del plazo no válida (AAAA-MM-DD y HH:MM).") from None


async def responsable_valido(uid: int | None) -> None:
    if uid is None:
        return
    u = await svc.identidad.cuenta(uid)
    if u is None or not u["activo"]:
        raise Rechazo("El responsable no es una cuenta activa.")


async def tarea(sesion, tid: int, bloquear: bool = False) -> Tarea:
    """La tarea o NoExiste. `bloquear`: con candado de fila (el contrato, que no trae la versión que leyó)."""
    t = await sesion.get(Tarea, tid, with_for_update=True) if bloquear else await sesion.get(Tarea, tid)
    if t is None:
        raise NoExiste("La tarea no existe.")
    return t


def bitacora(sesion, t: Tarea, u, texto: str) -> None:
    """Una línea del historial de la tarea (un comentario del sistema)."""
    sesion.add(TareaComentario(tarea_id=t.id, usuario_id=u.id, texto=texto, sistema=True))


def cambiar_estado(sesion, t: Tarea, nuevo: str, u) -> None:
    if nuevo == t.estado:
        return
    anterior = t.estado
    t.estado = nuevo
    if nuevo in reglas.CERRADOS:
        t.cerrada_en = reglas.ahora_utc()
        t.cerrada_por = u.id
    else:
        t.cerrada_en = None
        t.cerrada_por = None
    bitacora(sesion, t, u, f"Estado: {reglas.ETIQUETA_ESTADO[anterior]} → {reglas.ETIQUETA_ESTADO[nuevo]}")
    # Quien la encargó se entera de que se cerró (si no la cerró él).
    if nuevo == "hecha" and t.creado_por and t.creado_por != u.id:
        salida.avisar(sesion, t.creado_por, f"Tarea hecha por {u.nombre_completo}: {t.titulo[:200]}", "tarea",
                      evitar=u.id, destino=f"tarea:{t.id}")


async def crear_tarea(sesion, datos, u, origen: str = "qillqa", externo_id: str = "") -> Tarea:
    """Una tarea nueva con lo de `datos` (la forma de `TareaEntrada`): avisa y cuenta la asignación. No hace commit."""
    validar_tarea(datos.estado, datos.prioridad)
    validar_clase(datos.clase)
    await responsable_valido(datos.responsable_id)
    vence, con_hora = plazo(datos.vence_fecha, datos.vence_hora)
    # Lo nuevo entra ARRIBA de su columna (2026-11-09: «una tarea de hoy queda al final, detrás de las automáticas»).
    minimo = (await sesion.execute(select(func.coalesce(func.min(Tarea.orden), 0)).where(Tarea.estado == datos.estado))).scalar_one()
    t = Tarea(
        titulo=datos.titulo.strip(), descripcion=datos.descripcion, estado=datos.estado, prioridad=datos.prioridad,
        importante=datos.importante, responsable_id=datos.responsable_id, vence_en=vence, con_hora=con_hora, lista_id=datos.lista_id or None,
        orden=minimo - 1, etiquetas=reglas.limpiar_etiquetas(datos.etiquetas), checklist=reglas.limpiar_checklist(datos.checklist),
        plantilla=datos.plantilla[:40], clase=datos.clase or "", origen=origen, externo_id=externo_id, creado_por=u.id,
    )
    if datos.estado in reglas.CERRADOS:
        t.cerrada_en, t.cerrada_por = reglas.ahora_utc(), u.id
    sesion.add(t)
    await sesion.flush()
    await svc.poner_vinculos(sesion, f"tarea:{t.id}", datos.vinculos, u.id)
    svc.avisar_asignacion(sesion, t, u)
    await svc.emitir_asignacion(sesion, t, u)
    return t


async def cambiar_tarea(sesion, t: Tarea, datos, u) -> dict:
    """Cambio parcial (la forma de `TareaCambio`: solo cuenta lo que no es None): deja la bitácora, avisa, sube la
    versión, hace commit y devuelve la ficha. Modificado si `datos.version` ya no es la vigente."""
    if datos.version is not None and datos.version != t.version:
        raise Modificado("tarea_modificada", "Otra persona cambió esta tarea: se recargó la versión vigente.")
    validar_tarea(datos.estado, datos.prioridad)
    estado_antes = t.estado
    if datos.titulo is not None:
        t.titulo = datos.titulo.strip()
    if datos.descripcion is not None:
        t.descripcion = datos.descripcion
    if datos.prioridad is not None and datos.prioridad != t.prioridad:
        t.prioridad = datos.prioridad
    if datos.importante is not None:
        t.importante = datos.importante
    if datos.quitar_responsable:
        if t.responsable_id:
            bitacora(sesion, t, u, "Quedó sin responsable")
        t.responsable_id = None
    elif datos.responsable_id is not None and datos.responsable_id != t.responsable_id:
        await responsable_valido(datos.responsable_id)
        t.responsable_id = datos.responsable_id
        nombre = (await svc.nombres_usuarios(sesion, {datos.responsable_id})).get(datos.responsable_id, "")
        bitacora(sesion, t, u, f"Responsable: {nombre}")
        svc.avisar_asignacion(sesion, t, u)
        await svc.emitir_asignacion(sesion, t, u)
    if datos.quitar_plazo:
        t.vence_en, t.con_hora = None, False
    elif datos.vence_fecha is not None:
        t.vence_en, t.con_hora = plazo(datos.vence_fecha, datos.vence_hora)
    if datos.quitar_lista:
        t.lista_id = None
    elif datos.lista_id is not None:
        t.lista_id = datos.lista_id
    if datos.etiquetas is not None:
        t.etiquetas = reglas.limpiar_etiquetas(datos.etiquetas)
    if datos.checklist is not None:
        t.checklist = reglas.limpiar_checklist(datos.checklist)
    if datos.entregable is not None:
        entregable = datos.entregable.strip()[:300]
        if entregable and not (reglas.vinculo_valido(entregable) or entregable.startswith(("http://", "https://"))):
            raise Rechazo("El entregable es un documento del sistema (doc:12) o un enlace http(s).")
        t.entregable = entregable
    if datos.clase is not None:
        validar_clase(datos.clase)
        t.clase = datos.clase
    if datos.estado is not None:
        cambiar_estado(sesion, t, datos.estado, u)
    if datos.orden is not None:
        t.orden = datos.orden
    if datos.vinculos is not None:
        await svc.poner_vinculos(sesion, f"tarea:{t.id}", datos.vinculos, u.id)
    t.version += 1
    # Completada o reabierta, a las reglas de Qillqa (2026-11-12): desde la web o desde el bot, el mismo hecho.
    svc.emitir_estado_tarea(sesion, t, estado_antes, u)
    await sesion.commit()
    await svc.propagar(f"tarea:{t.id}")  # los mensajes del chat sobre la tarea, al día (2026-10-18)
    await sesion.refresh(t)
    return (await svc.serializar_tareas(sesion, [t]))[0]


async def comentar_tarea(sesion, t: Tarea, texto: str, u) -> None:
    """Un comentario de una persona (el «avance»): lo ven el responsable y quien la encargó y se cuenta como
    `tarea.comentada`. Hace commit."""
    c = TareaComentario(tarea_id=t.id, usuario_id=u.id, texto=texto.strip())
    sesion.add(c)
    await sesion.flush()   # su id va en la clave del hecho
    svc.emitir_comentario(sesion, t, c.id, c.texto, u)
    for destinatario in {t.responsable_id, t.creado_por}:
        salida.avisar(sesion, destinatario, f"{u.nombre_completo} comentó «{t.titulo[:120]}»: {texto[:200]}",
                      "tarea", evitar=u.id, destino=f"tarea:{t.id}")
    await sesion.commit()


async def detalle_tarea(sesion, t: Tarea) -> dict:
    """La ficha de la tarea con sus `comentarios` en orden: los de las personas y, con `sistema`, su historial."""
    datos = (await svc.serializar_tareas(sesion, [t]))[0]
    comentarios = (await sesion.execute(
        select(TareaComentario).where(TareaComentario.tarea_id == t.id).order_by(TareaComentario.creado_en, TareaComentario.id)
    )).scalars().all()
    nombres = await svc.nombres_usuarios(sesion, {c.usuario_id for c in comentarios if c.usuario_id})
    datos["comentarios"] = [
        {"id": c.id, "texto": c.texto, "sistema": c.sistema, "usuario_id": c.usuario_id,
         "usuario": nombres.get(c.usuario_id or 0, ""), "creado_en": c.creado_en.isoformat() if c.creado_en else None}
        for c in comentarios
    ]
    return datos


async def listar_tareas(sesion, *, vista: str = "todas", propias_de: int | None = None, responsable_id: int | None = None,
                        estado: str | None = None, lista_id: int | None = None, entidad: str | None = None,
                        etiqueta: str | None = None, q: str | None = None, incluir_cerradas: bool = False,
                        creado_por: int | None = None, cerradas_dias: int | None = None,
                        por_vencer_dias: int | None = None, limite: int = 500) -> list[dict]:
    """Las fichas de las tareas que pasan los filtros. Vistas: todas, mias, hoy (incluye lo vencido), vencidas, semana
    (hoy y los 7 días siguientes), sin_fecha, hechas. `propias_de`: de quién son «mías», «hoy», «vencidas» y «semana»
    cuando no se pide un responsable (la pantalla pasa a quien mira; None = las de todo el equipo). `responsable_id` 0 =
    sin responsable. `estado`: uno o varios, separados por coma. `por_vencer_dias` (2026-11-10): las que vencen de hoy a
    N días (el día de la entidad), como el aviso de plazos."""
    if vista not in reglas.VISTAS:
        raise Rechazo(f"Vista desconocida: {vista}.")
    # Lo que el sistema ya sabe que hay que hacer entra solo (recibidos, encargos).
    await tareas_automaticas.sincronizar(sesion)
    consulta = select(Tarea)
    condiciones = []
    if vista in ("mias", "hoy", "vencidas", "semana") and responsable_id is None and propias_de is not None:
        condiciones.append(Tarea.responsable_id == propias_de)
    if responsable_id is not None:
        condiciones.append(Tarea.responsable_id == (responsable_id or None))
    if creado_por is not None:
        condiciones.append(Tarea.creado_por == creado_por)
    # «vencidas» trae hasta este momento; una tarea con fecha sin hora vence al terminar su
    # día, así que se afina al serializar (campo `vencida`).
    ahora = reglas.ahora_utc()
    tz = svc.zona()
    _, hasta = reglas.rango_vista(vista, ahora, tz)
    if hasta is not None:
        condiciones.append(Tarea.vence_en.is_not(None))
        condiciones.append(Tarea.vence_en <= hasta)
    if vista == "sin_fecha":
        condiciones.append(Tarea.vence_en.is_(None))
    if por_vencer_dias is not None:
        desde = datetime.combine(ahora.astimezone(tz).date(), time(0), tz)
        condiciones.append(Tarea.vence_en.is_not(None))
        condiciones.append(Tarea.vence_en >= desde)
        condiciones.append(Tarea.vence_en < desde + timedelta(days=por_vencer_dias + 1))
    if estado:
        estados = [e for e in estado.split(",") if e in reglas.ESTADOS]
        condiciones.append(Tarea.estado.in_(estados))
    elif vista == "hechas":
        condiciones.append(Tarea.estado.in_(reglas.CERRADOS))
    elif cerradas_dias:
        condiciones.append(or_(Tarea.estado.in_(reglas.ABIERTOS),
                               and_(Tarea.estado == "hecha", Tarea.cerrada_en >= ahora - timedelta(days=cerradas_dias))))
    elif not incluir_cerradas:
        condiciones.append(Tarea.estado.in_(reglas.ABIERTOS))
    if lista_id is not None:
        condiciones.append(Tarea.lista_id == (lista_id or None))
    if entidad:
        ids = await svc.origenes_con(sesion, entidad.strip(), "tarea")
        condiciones.append(or_(Tarea.id.in_(ids or [0]), Tarea.entregable == entidad.strip()))
    if etiqueta:
        condiciones.append(Tarea.etiquetas.contains([etiqueta.lower()]))
    condiciones += condiciones_busqueda(q)
    if condiciones:
        consulta = consulta.where(and_(*condiciones))
    orden = Tarea.cerrada_en.desc() if vista == "hechas" else Tarea.vence_en.asc().nulls_last()
    filas = (await sesion.execute(consulta.order_by(orden, Tarea.orden, Tarea.id).limit(limite))).scalars().all()
    if vista in ("hoy", "semana"):
        filas = [t for t in filas if not reglas.ya_paso(t, ahora, tz)]
    datos = await svc.serializar_tareas(sesion, list(filas))
    if vista == "vencidas":
        datos = [t for t in datos if t["vencida"]]
    if vista != "hechas":
        datos.sort(key=reglas.orden_lista)
    return datos


def condiciones_busqueda(q: str | None) -> list:
    r"""Sin tildes y palabra por palabra (2026-11-13): «reunion comision» halla «Comisión: reunión». Cada palabra, en el
    título o en la descripción; todas deben estar, en cualquier orden.

    Y cada una ha de empezar una PALABRA, no aparecer en medio de otra (2026-12-09, Edison, sobre los buscadores del
    sistema: «pongo una palabra y muestra documentos que nada tienen que ver»). Con `strpos` —la versión anterior—
    «mina» salía en «determinación» y «agua» en «paraguas». `\m` es el principio de palabra de PostgreSQL; sigue
    siendo prefijo, así que «reun» halla «reunión», y lo que no sea letra o número va escapado, para que un «%» o un
    «_» de la búsqueda siga siendo una letra más."""
    def empieza_palabra(col, palabra: str):
        sin = func.translate(func.lower(col), reglas.CON_TILDE, reglas.SIN_TILDE)
        return sin.op("~")("\\m" + re.sub(r"([^a-z0-9])", r"\\\1", palabra))

    return [or_(*(empieza_palabra(col, palabra) for col in (Tarea.titulo, Tarea.descripcion)))
            for palabra in reglas.terminos_busqueda(q)]


# --- agenda ----------------------------------------------------------------------------------------------------------

# Lo pedido para una fecha ya pasada sigue en la lista una semana (para descartarlo o moverlo).
DIAS_ATRAS_POR_CONFIRMAR = 7


def con_zona(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=svc.zona())


def visibles_para(usuario_id: int | None, todas: bool = False):
    """Condición de visibilidad de un evento (2026-12-09): lo publicado, y además lo reservado de
    quien lo creó o lo tiene a cargo. Sin usuario, solo lo publicado. Con `todas` (interruptor manual
    de la entidad, 2026-12-14): todo el equipo ve también lo reservado, SIN publicarlo ni anunciarlo;
    `privado` no se toca, así que a Telegram no sale nada. Es visibilidad de lectura, nada más."""
    if todas:
        return true()
    publicado = EventoAgenda.privado.is_(False)
    if usuario_id is None:
        return publicado
    return or_(publicado, EventoAgenda.creado_por == usuario_id, EventoAgenda.responsable_id == usuario_id)


def validar_evento(datos) -> None:
    if datos.tipo not in ar.TIPOS:
        raise Rechazo(f"Tipo de evento desconocido: {datos.tipo}.")
    if datos.estado not in ar.ESTADOS:
        raise Rechazo(f"Estado desconocido: {datos.estado}.")
    if datos.modalidad not in ar.MODALIDADES:
        raise Rechazo(f"Modalidad desconocida: {datos.modalidad}.")
    if datos.fin is not None and con_zona(datos.fin) < con_zona(datos.inicio):
        raise Rechazo("El fin no puede ser anterior al inicio.")
    for p in datos.participantes:
        if p.rol not in ar.ROLES_PARTICIPANTE:
            raise Rechazo(f"Rol de participante desconocido: {p.rol}.")
        if not (p.usuario_id or p.persona_id or p.nombre.strip()):
            raise Rechazo("Cada participante es una cuenta, una persona del directorio o un nombre.")


def clave_participante(p) -> str:
    if p.usuario_id:
        return f"u:{p.usuario_id}"
    if p.persona_id:
        return f"p:{p.persona_id}"
    return f"n:{(p.nombre or '').strip().lower()}"


async def evento(sesion, eid: int, bloquear: bool = False) -> EventoAgenda:
    """El evento o NoExiste. `bloquear`: con candado de fila (el contrato)."""
    e = await sesion.get(EventoAgenda, eid, with_for_update=True) if bloquear else await sesion.get(EventoAgenda, eid)
    if e is None:
        raise NoExiste("El evento no existe.")
    return e


async def ficha_evento(sesion, e: EventoAgenda) -> dict:
    return (await svc.serializar_eventos(sesion, [e]))[e.id]


async def poner_participantes(sesion, e: EventoAgenda, lista, quien) -> None:
    """Deja los participantes del evento IGUAL a `lista` y avisa a las cuentas recién incluidas. No hace commit."""
    anteriores = {p.usuario_id for p in (await sesion.execute(
        select(EventoParticipante).where(EventoParticipante.evento_id == e.id)
    )).scalars().all() if p.usuario_id}
    await sesion.execute(delete(EventoParticipante).where(EventoParticipante.evento_id == e.id))
    vistas: set[str] = set()
    for p in lista[:60]:
        clave = clave_participante(p)
        if clave in vistas:
            continue
        vistas.add(clave)
        if p.usuario_id and await svc.identidad.cuenta(p.usuario_id) is None:
            raise Rechazo("Un participante no es una cuenta del sistema.")
        if p.persona_id:
            directorio = opcional("personas.v1")
            if directorio is None or not await directorio.existe(p.persona_id):
                raise Rechazo("Un participante no está en el directorio.")
        sesion.add(EventoParticipante(evento_id=e.id, usuario_id=p.usuario_id, persona_id=p.persona_id,
                                      nombre=p.nombre.strip()[:200], rol=p.rol, confirmado=p.confirmado))
        if p.usuario_id and p.usuario_id not in anteriores:
            cuando = e.inicio.astimezone(svc.zona()).strftime("%d/%m %H:%M") if not e.todo_el_dia else e.inicio.astimezone(svc.zona()).strftime("%d/%m")
            salida.avisar(sesion, p.usuario_id, f"Agenda: lo incluyeron en «{e.titulo[:150]}» ({cuando})", "agenda",
                          evitar=quien.id, destino=f"evento:{e.id}")


def aplicar_evento(e: EventoAgenda, datos) -> None:
    """Pone en el evento lo de `datos` (el modelo `EventoEntrada`: se mira qué campos viajaron)."""
    tz = svc.zona()
    inicio_antes = e.inicio
    inicio = con_zona(datos.inicio)
    fin = con_zona(datos.fin) if datos.fin else None
    if datos.todo_el_dia:
        inicio = datetime.combine(inicio.astimezone(tz).date(), time(0), tz)
        fin = datetime.combine(fin.astimezone(tz).date(), time(0), tz) if fin else None
    e.titulo = datos.titulo.strip()
    e.descripcion = datos.descripcion
    e.tipo, e.estado, e.modalidad = datos.tipo, datos.estado, datos.modalidad
    e.inicio, e.fin, e.todo_el_dia = inicio, fin, datos.todo_el_dia
    e.lugar = datos.lugar.strip()[:300]
    e.enlace = datos.enlace.strip()
    recurrencia_antes = e.recurrencia
    e.recurrencia = ar.limpiar_recurrencia(datos.recurrencia)
    e.responsable_id = datos.responsable_id
    if datos.recordatorio_minutos is not None and datos.recordatorio_minutos < 0:
        datos.recordatorio_minutos = None
    lista = ar.limpiar_recordatorios(datos.recordatorios) if "recordatorios" in datos.model_fields_set else None
    if e.recordatorio_minutos != datos.recordatorio_minutos or inicio_antes != e.inicio or (e.recordatorios or None) != (lista or None) \
            or recurrencia_antes != e.recurrencia:
        e.recordatorio_avisado_en = None  # un cambio de hora o de aviso vuelve a avisar
        e.recordatorios_avisados = []
    e.recordatorio_minutos = datos.recordatorio_minutos
    e.recordatorios = lista


async def crear_evento(sesion, datos, u, origen: str | None = None) -> dict:
    """Un evento nuevo con lo de `datos` (`EventoEntrada`): sus participantes, sus vínculos y su anuncio (lo confirmado,
    `evento.creado`; lo por confirmar, `evento.solicitado`). Hace commit y devuelve la ficha."""
    validar_evento(datos)
    e = EventoAgenda(creado_por=u.id, actualizado_por=u.id, excepciones=[],
                     privado=bool(getattr(datos, "privado", False)))
    if origen:
        e.origen = origen
    aplicar_evento(e, datos)
    sesion.add(e)
    await sesion.flush()
    await poner_participantes(sesion, e, datos.participantes, u)
    await svc.poner_vinculos(sesion, f"evento:{e.id}", datos.vinculos, u.id)
    await agenda_detectada.retirar_eco(sesion, e, datos.vinculos)
    await svc.anunciar_evento(sesion, e, u)
    await sesion.commit()
    return await ficha_evento(sesion, e)


async def reservar_evento(sesion, e: EventoAgenda, privado: bool, u) -> dict:
    """Reserva el evento (solo lo ven su autor y su responsable, y no sale ningún aviso) o lo publica
    (2026-12-09). Publicarlo lo anuncia por primera vez, como si se acabara de crear: por eso el
    anuncio va DESPUÉS de bajar la marca. Volver a reservarlo no retira el aviso que ya salió.
    Solo su autor o su responsable lo cambian. Devuelve la ficha."""
    if u.id not in (e.creado_por, e.responsable_id):
        raise SinPermiso("Reservar o publicar la actividad corresponde a quien la creó o la tiene a cargo.")
    if bool(e.privado) == bool(privado):
        return await ficha_evento(sesion, e)
    e.privado = bool(privado)
    e.actualizado_por = u.id
    if not privado:
        await svc.anunciar_evento(sesion, e, u, clave=f"evento:{e.id}:publicado")
    await sesion.commit()
    await sesion.refresh(e)   # el commit expira el objeto; sin esto, armar la ficha lee la base fuera de contexto
    if not privado:
        await svc.propagar(f"evento:{e.id}")   # mientras estuvo reservada no se movió: su tarjeta se pone al día ahora
    return await ficha_evento(sesion, e)


async def confirmar_evento(sesion, e: EventoAgenda, u) -> dict:
    """Da por buena una SOLICITUD (por confirmar, o descartada que se recupera): pasa al calendario y se anuncia.
    Lo que ya está en el calendario queda igual. Devuelve la ficha."""
    if not ar.en_calendario(e.estado):
        e.estado = "confirmado"
        e.version += 1
        e.actualizado_por = u.id
        await svc.anunciar_evento(sesion, e, u, clave=f"evento:{e.id}:creado:v{e.version}")
        await sesion.commit()
        await svc.propagar(f"evento:{e.id}")   # el aviso de la solicitud dice que ya se confirmó (2026-11-24)
        await sesion.refresh(e)
    return await ficha_evento(sesion, e)


async def cambiar_estado_evento(sesion, e: EventoAgenda, estado: str, u) -> dict:
    """Cambia SOLO el estado de una actividad, desde el botón «Estado» de su tarjeta (2026-11-24, Edison: la secretaria
    confirma o descarta de un toque cuando el diputado decide). Confirmar una solicitud la anuncia; descartar la saca del
    calendario sin mandar nada (se recupera en «Descartadas»); volverla a «por confirmar» la deja a la vista en el
    calendario. De una serie, solo mientras está por confirmar (después, cada fecha: `POST /ocurrencia`)."""
    if estado not in ar.ESTADOS:
        raise Rechazo("Estado de evento desconocido.")
    if estado == e.estado:
        return await ficha_evento(sesion, e)
    if estado == "confirmado" and not ar.en_calendario(e.estado):
        return await confirmar_evento(sesion, e, u)
    if e.recurrencia and ar.en_calendario(e.estado):
        raise Rechazo("Es una serie: cambie el estado de su fecha.")
    antes = e.estado
    e.estado = estado
    e.puesta_en_calendario = estado == ar.POR_CONFIRMAR and ar.en_calendario(antes)
    e.version += 1
    e.actualizado_por = u.id
    emitido = svc.emitir_cambio_evento(sesion, e, antes, None, u)
    if estado == "descartado" and e.origen == "detectado" and e.externo_id:
        await agenda_detectada.descartar_evento(sesion, e)
    await sesion.commit()
    if emitido not in svc.LOS_PONE_AL_DIA_EL_ANFITRION:
        await svc.propagar(f"evento:{e.id}")
    await sesion.refresh(e)
    return await ficha_evento(sesion, e)


async def reprogramar_evento(sesion, e: EventoAgenda, datos, u) -> dict:
    """Cambia SOLO la fecha y la hora (`datos`: inicio, fin, todo_el_dia, version): lo demás no se toca. Un fin sin
    enviar conserva la duración que tenía. Modificado si `datos.version` ya no es la vigente."""
    if datos.version is not None and datos.version != e.version:
        raise Modificado("evento_modificado", "Otra persona cambió este evento: se recargó la versión vigente.")
    tz = svc.zona()
    inicio = con_zona(datos.inicio)
    duracion = (e.fin - e.inicio) if e.fin and not e.todo_el_dia else None
    fin = con_zona(datos.fin) if datos.fin else (inicio + duracion if duracion and not datos.todo_el_dia else None)
    if datos.todo_el_dia:
        inicio = datetime.combine(inicio.astimezone(tz).date(), time(0), tz)
        fin = datetime.combine(fin.astimezone(tz).date(), time(0), tz) if fin else None
    if fin is not None and fin < inicio:
        raise Rechazo("El fin no puede ser anterior al inicio.")
    if e.inicio != inicio:
        e.recordatorio_avisado_en = None
        e.recordatorios_avisados = []
    inicio_antes = e.inicio
    e.inicio, e.fin, e.todo_el_dia = inicio, fin, datos.todo_el_dia
    e.version += 1
    e.actualizado_por = u.id
    emitido = svc.emitir_cambio_evento(sesion, e, e.estado, inicio_antes, u)   # `evento.reprogramado` si la fecha cambió
    await sesion.commit()
    if emitido not in svc.LOS_PONE_AL_DIA_EL_ANFITRION:
        await svc.propagar(f"evento:{e.id}")
    await sesion.refresh(e)
    return await ficha_evento(sesion, e)


async def descartar_evento(sesion, e: EventoAgenda, u) -> dict:
    """«No se hará» para una solicitud: queda como descartada, con su historia y sus vínculos, fuera de la lista y del
    calendario. Lo detectado en un documento no vuelve a proponerse."""
    if e.estado != ar.POR_CONFIRMAR:
        raise Rechazo("Solo se descarta lo que está por confirmar; un evento confirmado se cancela.")
    antes = e.estado
    e.estado = "descartado"
    e.puesta_en_calendario = False
    e.version += 1
    e.actualizado_por = u.id
    svc.emitir_cambio_evento(sesion, e, antes, None, u)   # `evento.descartado`: Qillqa pone al día los mensajes del chat
    if e.origen == "detectado" and e.externo_id:
        await agenda_detectada.descartar_evento(sesion, e)
    await sesion.commit()
    await sesion.refresh(e)
    return await ficha_evento(sesion, e)


async def cancelar_evento(sesion, e: EventoAgenda, u) -> dict:
    """Cancela lo que está en el calendario (confirmado o suspendido): queda con su historia, fuera de la programación y
    de los recordatorios. Es lo que hace la ficha de la Agenda al guardar el estado «Cancelado» (2026-11-10)."""
    if not ar.en_calendario(e.estado):
        raise Rechazo("Una solicitud no se cancela: se rechaza (o se confirma).")
    if e.estado == "cancelado":
        raise Rechazo("El evento ya estaba cancelado.")
    if e.estado == "realizado":
        raise Rechazo("El evento ya se realizó: no se cancela.")
    antes = e.estado
    e.estado = "cancelado"
    e.version += 1
    e.actualizado_por = u.id
    svc.emitir_cambio_evento(sesion, e, antes, None, u)   # `evento.cancelado` y `evento.estado`: Qillqa pone al día el chat
    await sesion.commit()
    await sesion.refresh(e)
    return await ficha_evento(sesion, e)


async def poner_en_calendario(sesion, ids: list[int], puesta: bool) -> list[int]:
    """Pone (o quita) solicitudes en el calendario como «por confirmar» (2026-11-24, Edison: la secretaria elige cuáles
    considera, marcando varias, y manda la imagen del día). Solo lo que sigue por confirmar; lo demás se pasa por alto.
    No es una edición de la actividad: no sube la versión (no pisa a quien la tiene abierta ni da 409 al arrastrarla) ni
    cambia quién la tocó por última vez. Devuelve los ids que quedaron como se pidió."""
    unicos = sorted({int(i) for i in ids})
    if not unicos:
        return []
    cond = and_(EventoAgenda.id.in_(unicos), EventoAgenda.estado == ar.POR_CONFIRMAR)
    await sesion.execute(update(EventoAgenda).where(cond).values(
        puesta_en_calendario=puesta, actualizado_en=EventoAgenda.actualizado_en).execution_options(synchronize_session=False))
    await sesion.commit()
    return list((await sesion.execute(select(EventoAgenda.id).where(cond).order_by(EventoAgenda.id))).scalars().all())


async def por_confirmar(sesion, descartadas: bool = False, choques=None, visible_para: int | None = None,
                        todas_visibles: bool = False) -> list[dict]:
    """La lista «Por confirmar»: las fichas de lo solicitado que aún no está en el calendario (o, con `descartadas`,
    lo descartado en los últimos 60 días), por fecha, cada una con `pasado` y `choques` (lo que ya ocupa esa hora en la
    agenda confirmada, si se pasa `choques`: una función asíncrona (evento, ficha) → lista)."""
    ahora = reglas.ahora_utc()
    if descartadas:
        cond = and_(EventoAgenda.estado == "descartado", EventoAgenda.actualizado_en >= ahora - timedelta(days=60))
    else:
        cond = and_(EventoAgenda.estado == ar.POR_CONFIRMAR, EventoAgenda.inicio >= ahora - timedelta(days=DIAS_ATRAS_POR_CONFIRMAR))
    cond = and_(cond, visibles_para(visible_para, todas_visibles))
    filas = list((await sesion.execute(select(EventoAgenda).where(cond).order_by(EventoAgenda.inicio).limit(300))).scalars().all())
    datos = await svc.serializar_eventos(sesion, filas)
    remitentes = await _remitentes_de(datos.values())
    fichas = []
    for e in filas:
        d = datos[e.id]
        d["pasado"] = e.inicio < ahora
        d["choques"] = []
        if choques is not None and not descartadas and not e.todo_el_dia and not d["pasado"]:
            d["choques"] = await choques(e, d)
        # Para los filtros de la lista (2026-11-23): de dónde vino y quién la envía (la organización, o quien firma).
        vinculos = [v["id"] for v in d.get("vinculos") or []]
        d["origen_solicitud"] = ar.origen_de_solicitud(e.origen, vinculos, e.externo_id)
        d["origen_solicitud_nombre"] = ar.ORIGENES_SOLICITUD[d["origen_solicitud"]]
        d["remitente"] = next((remitentes[v] for v in vinculos if remitentes.get(v)), "")
        fichas.append(d)
    return fichas


async def _remitentes_de(fichas) -> dict[str, str]:
    """{«entrada:N»: la organización que envía el recibido (o quien firma)} de los recibidos vinculados, por «recibidos.v1»;
    {} sin la Mesa de Partes o si falla (la lista sale igual, sin ese filtro)."""
    ids = sorted({int(v["id"].split(":", 1)[1]) for f in fichas for v in f.get("vinculos") or []
                  if str(v.get("id") or "").startswith("entrada:") and str(v["id"]).split(":", 1)[1].isdigit()})
    if not ids:
        return {}
    try:
        recibidos = opcional("recibidos.v1")
        de = await recibidos.fichas(ids) if recibidos is not None else {}
    except Exception:  # noqa: BLE001  (sola, sin anfitrión, o la Mesa de Partes falló)
        return {}
    return {f"entrada:{i}": str(f.get("remitente_membrete") or f.get("remitente") or "").strip() for i, f in (de or {}).items()}


# --- Reemplazar una reunión por otra (2026-12-15; minka/reemplazo.py) ------------------------------------------------

DESTINOS_QUE_PASAN = ("doc:", "entrada:")   # lo que se trabaja para la actividad pasa a la nueva; lo demás se queda


async def _vinculo_evento(sesion, origen: str, destino: str):
    from minka.modelos import VinculoMinka

    return (await sesion.execute(select(VinculoMinka).where(
        VinculoMinka.origen == origen, VinculoMinka.destino == destino))).scalars().first()


async def reemplazo_de(sesion, e: EventoAgenda) -> dict:
    """Lo que el evento reemplaza y lo que lo reemplazó: {reemplaza, reemplazado_por}, cada uno {id, titulo, inicio,
    estado, motivo} o None. Lo guarda el vínculo entre los dos eventos (`datos.reemplazo`: «a» o «por»)."""
    from minka.modelos import VinculoMinka

    salida_ = {"reemplaza": None, "reemplazado_por": None}
    filas = (await sesion.execute(select(VinculoMinka).where(
        VinculoMinka.origen == f"evento:{e.id}", VinculoMinka.destino.like("evento:%")))).scalars().all()
    for v in filas:
        sentido = (v.datos or {}).get("reemplazo")
        if sentido not in ("a", "por") or not v.destino[7:].isdigit():
            continue
        otro = await sesion.get(EventoAgenda, int(v.destino[7:]))
        if otro is None:
            continue
        salida_["reemplaza" if sentido == "a" else "reemplazado_por"] = {
            "id": otro.id, "titulo": otro.titulo, "inicio": otro.inicio.isoformat(), "todo_el_dia": bool(otro.todo_el_dia),
            "estado": otro.estado, "motivo": (v.datos or {}).get("motivo", ""),
            "fecha": (v.datos or {}).get("fecha", ""), "por": (v.datos or {}).get("por"),
        }
    return salida_


async def reemplazar_evento(sesion, viejo: EventoAgenda, datos, motivo: str, avisar: bool, u) -> dict:
    """El diputado cambió la reunión por otra (2026-12-15): un evento NUEVO con lo de `datos` (`EventoEntrada`: tema,
    convocados, hora, lugar) y el viejo, cancelado. Los dos quedan citados con el motivo («Reemplaza a…» /
    «Reemplazado por…»). Los documentos y recibidos del viejo pasan al nuevo, donde se ponen al día uno por uno
    (`documentos_del_evento`). Nace reservado si el viejo lo estaba. Con `avisar` falso, o reservado, nada sale al chat
    ni a Telegram: ni la cancelación ni el anuncio. Hace commit y devuelve la ficha del nuevo."""
    motivo = (motivo or "").strip()
    if not motivo:
        raise Rechazo("Escriba el motivo del cambio: queda en el historial de los dos eventos.")
    if viejo.recurrencia:
        raise Rechazo("Es una serie: reemplace la fecha en su ficha, no la serie entera.")
    if viejo.estado in ("cancelado", "realizado", "descartado"):
        raise Rechazo("Este evento ya no está vivo: no hay reunión que reemplazar.")
    if getattr(datos, "version", None) is not None and datos.version != viejo.version:
        raise Modificado("evento_modificado", "Otra persona cambió este evento: se recargó la versión vigente.")
    if (await reemplazo_de(sesion, viejo))["reemplazado_por"]:
        raise Rechazo("Este evento ya fue reemplazado.")
    validar_evento(datos)
    if datos.recurrencia:
        raise Rechazo("La reunión que reemplaza es una sola fecha.")
    reservado = bool(viejo.privado)
    nuevo = EventoAgenda(creado_por=u.id, actualizado_por=u.id, excepciones=[], privado=reservado)
    aplicar_evento(nuevo, datos)
    if not ar.en_calendario(nuevo.estado):
        nuevo.estado = "confirmado" if ar.en_calendario(viejo.estado) else viejo.estado
    sesion.add(nuevo)
    await sesion.flush()
    await poner_participantes(sesion, nuevo, datos.participantes, u)
    o_viejo, o_nuevo = f"evento:{viejo.id}", f"evento:{nuevo.id}"
    del_viejo = (await svc.vinculos_de(sesion, [o_viejo])).get(o_viejo, [])
    pasan = [d for d in del_viejo if d.startswith(DESTINOS_QUE_PASAN)]
    await svc.poner_vinculos(sesion, o_nuevo, [*datos.vinculos, *pasan], u.id)
    await svc.poner_vinculos(sesion, o_viejo, [d for d in del_viejo if d not in pasan], u.id)
    await sesion.flush()
    hoy = datetime.now(svc.zona()).isoformat(timespec="minutes")
    from minka.modelos import VinculoMinka

    for origen, destino, sentido in ((o_nuevo, o_viejo, "a"), (o_viejo, o_nuevo, "por")):
        v = await _vinculo_evento(sesion, origen, destino)
        if v is None:
            v = VinculoMinka(origen=origen, destino=destino, creado_por=u.id)
            sesion.add(v)
        v.datos = {"reemplazo": sentido, "motivo": motivo[:500], "fecha": hoy, "por": u.id,
                   "documentos": pasan if sentido == "por" else []}
    antes = viejo.estado
    viejo.estado = "cancelado"
    viejo.version += 1
    viejo.actualizado_por = u.id
    salida.bitacora(sesion, u.id, "agenda", f"Actividad {viejo.id} reemplazada por la {nuevo.id}: {motivo[:200]}")
    callado = reservado or not avisar
    if not callado:
        svc.emitir_cambio_evento(sesion, viejo, antes, None, u)
        await svc.anunciar_evento(sesion, nuevo, u)
    await sesion.commit()
    await sesion.refresh(nuevo)
    return await ficha_evento(sesion, nuevo)


async def documentos_del_evento(sesion, e: EventoAgenda) -> dict:
    """Cada documento vinculado al evento, en qué va y si su texto anuncia otra fecha, otra hora u otro tema que el del
    evento (minka/reemplazo.py): {documentos: [...], alertas: n, reemplazo: {...}}. Lo que se ofrece por cada uno
    (`accion`) y el texto nuevo sugerido (`reemplazos`), para que la ficha lo ponga al día sin salir de ella."""
    from datetime import date as _date

    from minka import reemplazo as rz

    tz = svc.zona()
    origen = f"evento:{e.id}"
    destinos = [d for d in (await svc.vinculos_de(sesion, [origen])).get(origen, []) if d.startswith("doc:") and d[4:].isdigit()]
    docs = opcional("documentos.v1")
    fichas = await docs.fichas([int(d[4:]) for d in destinos]) if destinos and docs is not None else {}
    situaciones = await svc.situaciones_de(set(destinos))
    inicio = e.inicio.astimezone(tz)
    hora = None if e.todo_el_dia else inicio.time().replace(second=0, microsecond=0)
    hora_fin = e.fin.astimezone(tz).time().replace(second=0, microsecond=0) if e.fin and not e.todo_el_dia else None
    if hora_fin == hora:
        hora_fin = None
    tema = rz.tema_de(e.titulo)
    nombre = rz.nombre_de_actividad(e.titulo)
    salida_docs = []
    for d in destinos:
        f = fichas.get(int(d[4:]))
        if f is None:
            continue
        try:
            referencia = _date.fromisoformat((f.get("fecha_campo") or "")[:10])
        except ValueError:
            referencia = inicio.date()
        # Lo anunciado puede ser anterior a la fecha del documento cuando se fechó después: se mira desde la más temprana.
        detectados = agenda_detectada.detectar(f.get("texto") or "", min(referencia, inicio.date()))
        r = rz.revisar(detectados, inicio.date(), hora, tema)
        sit = situaciones.get(d) or {}
        numerado = f.get("numero") is not None
        accion = rz.accion_sugerida(numerado, sit.get("clave"), r)
        salida_docs.append({
            "id": d, "doc_id": f["id"], "mostrado": f.get("mostrado") or "", "asunto": f.get("asunto") or "",
            "estado": f.get("estado") or "", "numerado": numerado, "situacion": sit or None,
            "entregado": sit.get("clave") in rz.ENTREGADOS, "revision": r, "alerta": rz.alerta(r),
            "accion": accion, "accion_texto": rz.ACCIONES[accion],
            "reemplazos": rz.reemplazos_sugeridos(detectados, inicio.date(), hora, hora_fin, nombre) if rz.alerta(r) else [],
        })
    salida_docs.sort(key=lambda x: (not x["alerta"], x["doc_id"]))
    return {"documentos": salida_docs, "alertas": sum(1 for x in salida_docs if x["alerta"]),
            "reemplazo": await reemplazo_de(sesion, e),
            "evento": {"id": e.id, "titulo": e.titulo, "fecha": inicio.date().isoformat(), "hora": hora.strftime("%H:%M") if hora else "",
                       "nombre": nombre or "", "privado": bool(e.privado)}}


async def desvincular_documento(sesion, e: EventoAgenda, destino: str, u) -> dict:
    """Quita UN vínculo del evento (el documento que era de la reunión reemplazada y no de esta). Sin avisos. Commit."""
    origen = f"evento:{e.id}"
    actuales = (await svc.vinculos_de(sesion, [origen])).get(origen, [])
    if destino not in actuales:
        raise NoExiste("Ese documento no está vinculado a este evento.")
    await svc.poner_vinculos(sesion, origen, [d for d in actuales if d != destino], u.id)
    e.actualizado_por = u.id
    salida.bitacora(sesion, u.id, "agenda", f"{destino} desvinculado de la actividad {e.id}")
    await sesion.commit()
    await sesion.refresh(e)
    return await ficha_evento(sesion, e)
