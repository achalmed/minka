"""Tareas y Agenda en la base (2026-10-06): vínculos, nombres legibles de lo vinculado, serialización y
recordatorios de plazo. Las reglas puras están en servicios/tareas_reglas.py y servicios/agenda_reglas.py.

Vínculo = fila de `minka_vinculos` (modelos_tareas.VinculoMinka) con origen `tarea:N` o `evento:N`; hasta la fase
10.2b (2026-10-20) eran filas de tipo `vinculo` de la tabla `relaciones` de Qillqa. Qillqa los lee por «vinculos.v1».
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from tiqsi.modulo import Perezosa, opcional
from tiqsi.puertos import Usuario

from minka.modelos import AgendaToken, EventoAgenda, EventoParticipante, ListaTareas, Tarea, VinculoMinka
from minka.config import config
from minka import eventos as salida
from minka import agenda_reglas as ar
from minka import ocurrencias as oc
from minka import tareas_reglas as reglas

log = logging.getLogger("qillqa.tareas")

TIPO_VINCULO = "vinculo"

identidad = Perezosa("identidad.v1")


def zona() -> ZoneInfo:
    try:
        return ZoneInfo(config.zona_horaria)
    except Exception:
        return ZoneInfo("UTC")


# --- vínculos ------------------------------------------------------------------------------


async def vinculos_de(sesion: AsyncSession, origenes: list[str]) -> dict[str, list[str]]:
    if not origenes:
        return {}
    filas = (await sesion.execute(
        select(VinculoMinka.origen, VinculoMinka.destino).where(VinculoMinka.origen.in_(origenes)).order_by(VinculoMinka.id)
    )).all()
    salida: dict[str, list[str]] = {o: [] for o in origenes}
    for o, d in filas:
        salida.setdefault(o, []).append(d)
    return salida


async def poner_vinculos(sesion: AsyncSession, origen: str, destinos: list[str], usuario_id: int | None) -> None:
    """Deja los vínculos de `origen` IGUAL a `destinos` (no hace commit; en la sesión de quien llama)."""
    queridos = [d.strip() for d in destinos if reglas.vinculo_valido(d) and d.strip() != origen]
    queridos = list(dict.fromkeys(queridos))[:30]
    actuales = (await sesion.execute(select(VinculoMinka).where(VinculoMinka.origen == origen))).scalars().all()
    for r in actuales:
        if r.destino not in queridos:
            await sesion.delete(r)
    tienen = {r.destino for r in actuales}
    for d in queridos:
        if d not in tienen:
            sesion.add(VinculoMinka(origen=origen, destino=d, datos={}, creado_por=usuario_id))


async def quitar_vinculos(sesion: AsyncSession, origen: str) -> None:
    """Los vínculos que salen de `origen` y los que llegan a él (otra tarea o evento que lo vinculaba)."""
    await sesion.execute(delete(VinculoMinka).where((VinculoMinka.origen == origen) | (VinculoMinka.destino == origen)))


async def origenes_con(sesion: AsyncSession, destino: str, prefijo: str) -> list[int]:
    """Ids de las tareas (prefijo 'tarea') o eventos ('evento') vinculados a `destino`."""
    filas = (await sesion.execute(
        select(VinculoMinka.origen).where(VinculoMinka.destino == destino, VinculoMinka.origen.like(f"{prefijo}:%"))
    )).scalars().all()
    salida = []
    for o in filas:
        try:
            salida.append(int(o.split(":", 1)[1]))
        except (IndexError, ValueError):
            continue
    return salida


async def repuntar_vinculos(sesion: AsyncSession, viejos: list[str], nuevo: str) -> None:
    """Lo que apuntaba a `viejos` (eventos fusionados) apunta a `nuevo`, sin repetir; lo que salía de ellos se borra."""
    ya = {o for o in (await sesion.execute(select(VinculoMinka.origen).where(VinculoMinka.destino == nuevo))).scalars()}
    for r in (await sesion.execute(select(VinculoMinka).where(VinculoMinka.destino.in_(viejos)).order_by(VinculoMinka.id))).scalars().all():
        if r.origen in ya or r.origen == nuevo:
            await sesion.delete(r)
        else:
            r.destino = nuevo
            ya.add(r.origen)
    await sesion.flush()
    await sesion.execute(delete(VinculoMinka).where(VinculoMinka.origen.in_(viejos)))


async def etiquetas_de(sesion: AsyncSession, destinos: set[str]) -> dict[str, str]:
    """Nombre legible y vigente de cada destino: el resolvedor central (servicios/etiquetas.py). Sin él (Minka sola,
    fase 10.2b M3), las tareas y los eventos los nombra ella misma, como sus resolutores; lo ajeno queda con su clave."""
    if not destinos:
        return {}
    etiquetas = opcional("etiquetas.v1")
    if etiquetas is not None:
        return await etiquetas.de(destinos)
    ids = {p: {int(d.split(":", 1)[1]) for d in destinos if d.startswith(f"{p}:") and d.split(":", 1)[1].isdigit()}
           for p in ("tarea", "evento")}
    nombres: dict[str, str] = {}
    if ids["tarea"]:
        for i, titulo in (await sesion.execute(select(Tarea.id, Tarea.titulo).where(Tarea.id.in_(ids["tarea"])))).all():
            nombres[f"tarea:{i}"] = f"Tarea: {titulo[:90]}"
    if ids["evento"]:
        for i, titulo in (await sesion.execute(
                select(EventoAgenda.id, EventoAgenda.titulo).where(EventoAgenda.id.in_(ids["evento"])))).all():
            nombres[f"evento:{i}"] = f"Evento: {titulo[:90]}"
    return nombres


async def situaciones_de(destinos: set[str]) -> dict[str, dict]:
    """En qué va cada documento o recibido vinculado ({clave, texto, ayuda}; 2026-12-13): lo dice su dueño, por
    «etiquetas.v1».situaciones. Sin anfitrión, con uno anterior a esa función o si falla, nada: el vínculo se lee igual."""
    etiquetas = opcional("etiquetas.v1") if destinos else None
    situaciones = getattr(etiquetas, "situaciones", None)
    if situaciones is None:
        return {}
    try:
        return await situaciones({d for d in destinos if d.startswith(("doc:", "entrada:"))})
    except Exception:  # noqa: BLE001: el estado es un adorno; sin él la ficha sale igual
        return {}


def _vinculo(destino: str, nombres: dict[str, str], situaciones: dict[str, dict], respuestas: dict[str, dict] | None = None,
             cuentas: dict[int, str] | None = None) -> dict:
    """Un vínculo como lo lee la pantalla: su clave, su nombre vigente y, si tiene trámite, en qué va. En una actividad
    (`respuestas` no es None), cada documento de la entidad es un invitado y lleva su `respuesta` (None: no respondió;
    2026-12-15, minka/respuestas.py)."""
    from minka import respuestas as rs

    s = situaciones.get(destino)
    salida = {"id": destino, "texto": nombres.get(destino, destino), **({"situacion": s} if s else {})}
    if respuestas is not None and rs.es_invitado(destino):
        salida["respuesta"] = rs.para_mostrar(respuestas.get(destino), cuentas)
    return salida


async def _reservada(entidad: str) -> bool:
    """Si `entidad` es una actividad reservada (2026-12-09). Se consulta aquí, y no en cada sitio que propaga, para que
    ninguna ruta se salte la regla: mientras está reservada, nada suyo se mueve fuera del sistema."""
    if not entidad.startswith("evento:") or not entidad[7:].isdigit():
        return False
    from minka import db

    async with db.SesionMinka() as sesion:
        return bool(await sesion.scalar(select(EventoAgenda.privado).where(EventoAgenda.id == int(entidad[7:]))))


async def propagar(entidad: str) -> None:
    """Lo vinculado que muestra el nombre de esta tarea o evento (los mensajes del chat), al día. DESPUÉS del commit:
    lo hace quien guarda las etiquetas, con su propia sesión (fase 10.2b).

    Una actividad RESERVADA no propaga: la tarjeta que ya tuviera en el grupo se queda como estaba hasta que se
    publique. Antes de esto (2026-12-09), mover una reservada no mandaba aviso nuevo pero sí editaba la leyenda de
    su tarjeta en Telegram, con lo que el grupo veía el cambio igual."""
    if await _reservada(entidad):
        return
    etiquetas = opcional("etiquetas.v1")
    if etiquetas is not None:
        await etiquetas.propagar(entidad)


# --- usuarios ------------------------------------------------------------------------------


async def usuarios_activos(sesion: AsyncSession) -> list[dict]:
    filas = sorted((c for c in await identidad.cuentas() if c["activo"]), key=lambda c: c["nombre_completo"])
    return [{"id": c["id"], "usuario": c["usuario"], "nombre": c["nombre_completo"], "rol": c["rol"], "cargo": c["cargo"]}
            for c in filas]


async def nombres_usuarios(sesion: AsyncSession, ids: set[int]) -> dict[int, str]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return {c["id"]: c["nombre_completo"] for c in await identidad.cuentas() if c["id"] in ids}


async def cuenta_por_token(sesion: AsyncSession, token: str) -> tuple[AgendaToken, dict] | None:
    """La dirección secreta de una persona (la del calendario, que sirve también a «mis tareas» en JSON) → su fila y
    su cuenta activa, o None. Marca el uso; el commit es de quien llama."""
    if not token:
        return None
    fila = (await sesion.execute(select(AgendaToken).where(AgendaToken.token == token))).scalar_one_or_none()
    if fila is None:
        return None
    c = await identidad.cuenta(fila.usuario_id)
    if c is None or not c["activo"]:
        return None
    fila.usado_en = reglas.ahora_utc()
    return fila, c


# --- serialización -------------------------------------------------------------------------


def _iso(dt: datetime | None) -> str | None:
    """ISO con la hora de la entidad (no la de Greenwich): lo que se lee es lo que se ve."""
    return dt.astimezone(zona()).isoformat() if dt else None


async def serializar_tareas(sesion: AsyncSession, tareas: list[Tarea]) -> list[dict]:
    tz = zona()
    ahora = reglas.ahora_utc()
    vinc = await vinculos_de(sesion, [f"tarea:{t.id}" for t in tareas])
    todos = {d for lista in vinc.values() for d in lista} | {t.entregable for t in tareas if reglas.vinculo_valido(t.entregable)}
    nombres_v = await etiquetas_de(sesion, todos)
    situaciones_v = await situaciones_de(set(todos))
    nombres_u = await nombres_usuarios(sesion, {t.responsable_id for t in tareas} | {t.creado_por for t in tareas})
    listas = {}
    ids_listas = {t.lista_id for t in tareas if t.lista_id}
    if ids_listas:
        listas = {lst.id: lst for lst in (await sesion.execute(select(ListaTareas).where(ListaTareas.id.in_(ids_listas)))).scalars().all()}
    salida = []
    for t in tareas:
        lst = listas.get(t.lista_id) if t.lista_id else None
        vencida, pasada = reglas.vencida_o_pasada(t, ahora, tz)
        salida.append({
            "id": t.id,
            "titulo": t.titulo,
            "descripcion": t.descripcion,
            "estado": t.estado,
            "prioridad": t.prioridad,
            "importante": bool(t.importante),
            "cuadrante": reglas.cuadrante(None if pasada else t.vence_en, t.prioridad, bool(t.importante), ahora),
            "responsable_id": t.responsable_id,
            "responsable": nombres_u.get(t.responsable_id or 0, ""),
            "vence_en": _iso(t.vence_en),
            "vence_fecha": t.vence_en.astimezone(tz).date().isoformat() if t.vence_en else None,
            "vence_hora": t.vence_en.astimezone(tz).strftime("%H:%M") if t.vence_en and t.con_hora else None,
            "con_hora": t.con_hora,
            "vencida": vencida,
            # Una reunión o un evento cuya fecha ya pasó: no está vencida (2026-11-24).
            "pasada": pasada,
            "actividad": reglas.es_actividad(t.titulo, t.origen or "", t.clase or ""),
            "lista_id": t.lista_id,
            "lista": lst.nombre if lst else "",
            "lista_color": lst.color if lst else "",
            "orden": t.orden,
            "etiquetas": t.etiquetas or [],
            "checklist": t.checklist or [],
            "plantilla": t.plantilla,
            "clase": reglas.clase_tarea(t.titulo, t.origen, t.clase or "", vinc.get(f"tarea:{t.id}", [])),
            "clase_elegida": t.clase or "",
            "entregable": t.entregable,
            "entregable_texto": nombres_v.get(t.entregable, t.entregable),
            "vinculos": [_vinculo(d, nombres_v, situaciones_v) for d in vinc.get(f"tarea:{t.id}", [])],
            "origen": t.origen,
            # A mano o creada por el sistema (2026-11-09): lo decide el servidor en un solo lugar.
            "automatica": reglas.es_automatica(t.origen),
            "version": t.version,
            "creado_por": t.creado_por,
            "creado_por_nombre": nombres_u.get(t.creado_por or 0, ""),
            "creado_en": _iso(t.creado_en),
            "actualizado_en": _iso(t.actualizado_en),
            "cerrada_en": _iso(t.cerrada_en),
        })
    return salida


async def participantes_de(sesion: AsyncSession, ids: list[int]) -> dict[int, list[dict]]:
    if not ids:
        return {}
    filas = (await sesion.execute(select(EventoParticipante).where(EventoParticipante.evento_id.in_(ids)).order_by(EventoParticipante.id))).scalars().all()
    nombres_u = await nombres_usuarios(sesion, {p.usuario_id for p in filas if p.usuario_id})
    ids_p = {p.persona_id for p in filas if p.persona_id}
    personas = {}
    if ids_p:
        directorio = opcional("personas.v1")   # sin el directorio, el nombre guardado en la fila
        personas = await directorio.nombres(ids_p) if directorio is not None else {}
    salida: dict[int, list[dict]] = {i: [] for i in ids}
    for p in filas:
        nombre = nombres_u.get(p.usuario_id or 0) or personas.get(p.persona_id or 0) or p.nombre
        salida.setdefault(p.evento_id, []).append({
            "id": p.id, "usuario_id": p.usuario_id, "persona_id": p.persona_id, "nombre": nombre or "(sin nombre)",
            "rol": p.rol, "confirmado": p.confirmado,
            "clave": f"u:{p.usuario_id}" if p.usuario_id else f"p:{p.persona_id}" if p.persona_id else f"n:{(p.nombre or '').strip().lower()}",
        })
    return salida


async def serializar_eventos(sesion: AsyncSession, eventos: list[EventoAgenda]) -> dict[int, dict]:
    ids = [e.id for e in eventos]
    part = await participantes_de(sesion, ids)
    vinc = await vinculos_de(sesion, [f"evento:{i}" for i in ids])
    nombres_v = await etiquetas_de(sesion, {d for lista in vinc.values() for d in lista})
    situaciones_v = await situaciones_de({d for lista in vinc.values() for d in lista})
    from minka import respuestas as rs

    resp = await rs.de_eventos(sesion, [f"evento:{i}" for i in ids])
    nombres_u = await nombres_usuarios(sesion, {e.responsable_id for e in eventos} | {e.creado_por for e in eventos}
                                       | {e.actualizado_por for e in eventos}
                                       | {r.get("por") for d in resp.values() for r in d.values() if r.get("por")})
    return {
        e.id: {
            "id": e.id,
            "titulo": e.titulo,
            "descripcion": e.descripcion,
            "tipo": e.tipo,
            "estado": e.estado,
            "inicio": _iso(e.inicio),
            "fin": _iso(e.fin),
            "todo_el_dia": e.todo_el_dia,
            "lugar": e.lugar,
            "modalidad": e.modalidad,
            "enlace": e.enlace,
            "recurrencia": e.recurrencia,
            "excepciones": e.excepciones or [],
            # Lo que cada ocurrencia de la serie tiene de suyo (2026-11-11): {"AAAA-MM-DD": {responsable_id, …}}.
            "ocurrencias": getattr(e, "ocurrencias", None) or {},
            "responsable_id": e.responsable_id,
            "responsable": nombres_u.get(e.responsable_id or 0, ""),
            "participantes": part.get(e.id, []),
            "vinculos": [_vinculo(d, nombres_v, situaciones_v, resp.get(f"evento:{e.id}", {}), nombres_u) for d in vinc.get(f"evento:{e.id}", [])],
            # Cuántos invitados respondieron y qué (2026-12-15): la confirmación general es `todos`.
            "asistencia": rs.resumen([resp.get(f"evento:{e.id}", {}).get(d) for d in vinc.get(f"evento:{e.id}", []) if rs.es_invitado(d)]),
            "origen": e.origen,
            "version": e.version,
            "creado_por": e.creado_por,
            # Autoría (2026-10-18): la ficha la dice en una línea tenue, nunca la grilla.
            "creado_por_nombre": nombres_u.get(e.creado_por or 0, ""),
            "creado_en": _iso(e.creado_en),
            "actualizado_por": e.actualizado_por,
            "actualizado_por_nombre": nombres_u.get(e.actualizado_por or 0, ""),
            "actualizado_en": _iso(e.actualizado_en),
            # Una solicitud que se ve en el calendario como «por confirmar» (2026-11-24); lo confirmado no lo necesita.
            "puesta_en_calendario": bool(getattr(e, "puesta_en_calendario", False)) and e.estado == ar.POR_CONFIRMAR,
            # Reservado (2026-12-09): solo lo ven su autor y su responsable, y no ha salido ningún aviso.
            "privado": bool(getattr(e, "privado", False)),
            "recordatorio_minutos": e.recordatorio_minutos,
            # Los que valen (2026-11-09): lista explícita, o None = los del tipo.
            "recordatorios": ar.recordatorios_de(e.recordatorios, e.recordatorio_minutos),
            "repeticion": ar.describir_recurrencia(e.recurrencia, e.inicio.astimezone(zona())) if e.recurrencia else "",
        }
        for e in eventos
    }


# --- avisos y recordatorios ----------------------------------------------------------------


def avisar_asignacion(sesion: AsyncSession, t: Tarea, quien: Usuario) -> None:
    salida.avisar(sesion, t.responsable_id, f"Nueva tarea para usted: {t.titulo[:200]}", "tarea",
                  evitar=quien.id, destino=f"tarea:{t.id}")


async def emitir_asignacion(sesion: AsyncSession, t: Tarea, quien: Usuario) -> None:
    salida.emitir(sesion, "tarea.asignada", f"tarea:{t.id}",
                  {"titulo": t.titulo, "responsable_id": t.responsable_id, "vence": t.vence_en.isoformat() if t.vence_en else ""},
                  clave=f"tarea:{t.id}:asignada:{t.responsable_id}", usuario_id=quien.id if quien else None)


# Lo que una persona hace con una tarea o un evento, para las reglas de Qillqa (2026-11-12, «funciones que faltan en los
# contratos»): la web y el bot pasan por `acciones`, que llama a estas, y así los dos lo cuentan igual. La clave lleva la
# versión (o el comentario): completar, reabrir y volver a completar son tres hechos, no uno. Ninguna tiene regla de
# fábrica que publique en el chat: el aviso «Agendado» que ya está en el tema lo pone al día `propagar` (otra fecha,
# «Cancelado»), y un segundo mensaje lo repetiría.


def _datos_tarea(t: Tarea) -> dict:
    return {"titulo": t.titulo, "responsable_id": t.responsable_id, "creado_por": t.creado_por,
            "vence": t.vence_en.isoformat() if t.vence_en else ""}


def emitir_estado_tarea(sesion: AsyncSession, t: Tarea, anterior: str, quien: Usuario) -> str | None:
    """`tarea.completada` al quedar hecha; `tarea.reabierta` al volver de hecha o cancelada a una columna abierta. Tras
    subir la versión (va en la clave). → el tipo emitido, o None. Sin commit."""
    if anterior == t.estado:
        return None
    datos, quien_id = {**_datos_tarea(t), "estado": t.estado, "estado_anterior": anterior}, quien.id if quien else None
    # Cada tipo escrito en su llamada: la prueba de cableado de Qillqa los lee así (test_eventos_cableados).
    if t.estado == "hecha":
        salida.emitir(sesion, "tarea.completada", f"tarea:{t.id}", datos, clave=f"tarea:{t.id}:completada:v{t.version}",
                      usuario_id=quien_id)
        return "tarea.completada"
    if anterior in reglas.CERRADOS and t.estado in reglas.ABIERTOS:
        salida.emitir(sesion, "tarea.reabierta", f"tarea:{t.id}", datos, clave=f"tarea:{t.id}:reabierta:v{t.version}",
                      usuario_id=quien_id)
        return "tarea.reabierta"
    return None


def emitir_comentario(sesion: AsyncSession, t: Tarea, comentario_id: int, texto: str, quien: Usuario) -> None:
    """`tarea.comentada`: el avance que una persona deja en la tarea (uno por comentario). Sin commit."""
    salida.emitir(sesion, "tarea.comentada", f"tarea:{t.id}", {**_datos_tarea(t), "texto": texto[:500],
                  "autor_id": quien.id if quien else None},
                  clave=f"tarea:{t.id}:comentario:{comentario_id}", usuario_id=quien.id if quien else None)


def emitir_cambio_evento(sesion: AsyncSession, e: EventoAgenda, estado_antes: str, inicio_antes, quien: Usuario) -> str | None:
    """`evento.estado` (cambió de estado; si es cancelado, también `evento.cancelado`), `evento.descartado` (lo que no se
    hará) o `evento.reprogramado` (otra fecha u hora de lo que sigue vivo). Tras subir la versión. → el tipo emitido, o
    None. Con los de `LOS_PONE_AL_DIA_EL_ANFITRION`, quien llama no propaga."""
    if getattr(e, "privado", False):
        return None   # reservado: nada sale hasta publicarlo (2026-12-09)
    datos = {"titulo": e.titulo, "tipo": e.tipo, "inicio": e.inicio.isoformat() if e.inicio else "", "lugar": e.lugar or "",
             "responsable_id": e.responsable_id, "estado": e.estado, "estado_anterior": estado_antes}
    quien_id, entidad = quien.id if quien else None, f"evento:{e.id}"
    if e.estado != estado_antes and e.estado == "descartado":
        salida.emitir(sesion, "evento.descartado", entidad, datos, clave=f"{entidad}:descartado:v{e.version}", usuario_id=quien_id)
        return "evento.descartado"
    if e.estado != estado_antes and not (e.estado == "confirmado" and not ar.en_calendario(estado_antes)):
        # Todo cambio de estado se cuenta (2026-11-24, Edison: «volver a mandar solo cuando se confirma o se cambia de
        # estado»), salvo confirmar una solicitud (lo cuenta `evento.creado`) y descartar (no se manda nada).
        if e.estado == "cancelado":
            salida.emitir(sesion, "evento.cancelado", entidad, datos, clave=f"{entidad}:cancelado:v{e.version}", usuario_id=quien_id)
        salida.emitir(sesion, "evento.estado", entidad, datos, clave=f"{entidad}:estado:v{e.version}", usuario_id=quien_id)
        return "evento.estado"
    if inicio_antes is not None and e.inicio != inicio_antes and e.estado not in ar.INACTIVOS:
        salida.emitir(sesion, "evento.reprogramado", entidad, {**datos, "inicio_anterior": inicio_antes.isoformat()},
                      clave=f"{entidad}:reprogramado:v{e.version}", usuario_id=quien_id)
        return "evento.reprogramado"
    return None


# Al recibirlos, Qillqa publica o retira el aviso y DESPUÉS pone al día lo demás que nombra la actividad: propagar aquí
# editaba, con sus archivos, un aviso que se estaba retirando (2026-11-24).
LOS_PONE_AL_DIA_EL_ANFITRION = ("evento.reprogramado", "evento.estado", "evento.descartado")


def emitir_estado_en_serie(sesion: AsyncSession, e: EventoAgenda, fecha: str, antes: str, ahora: str, alcance: str,
                              quien: Usuario) -> bool:
    """`evento.estado` de UNA fecha de una serie (o de ella y las siguientes: `alcance`), con su fecha (2026-11-24); si es
    cancelado, también `evento.cancelado`. Tras subir la versión. → si emitió."""
    if antes == ahora:
        return False
    local = e.inicio.astimezone(zona())
    inicio = datetime.combine(datetime.fromisoformat(fecha).date(), local.time(), zona())
    datos = {"titulo": oc.sin_ordinal(e.titulo), "tipo": e.tipo, "inicio": inicio.isoformat(), "lugar": e.lugar or "",
             "responsable_id": e.responsable_id, "estado": ahora, "estado_anterior": antes, "alcance": alcance, "ocurrencia": fecha}
    for tipo in (("cancelado",) if ahora == "cancelado" else ()) + ("estado",):
        salida.emitir(sesion, f"evento.{tipo}", f"evento:{e.id}", datos,
                      clave=f"evento:{e.id}:{fecha}:{tipo}:v{e.version}", usuario_id=quien.id if quien else None)
    return True


async def recordatorios(sesion: AsyncSession) -> int:
    """Aviso en la campana del responsable de cada tarea abierta que vence en las próximas
    24 horas o ya venció, una vez al día por tarea (tipo `plazo`). Hace commit."""
    ahora = reglas.ahora_utc()
    tareas = (await sesion.execute(
        select(Tarea).where(Tarea.estado.in_(reglas.ABIERTOS), Tarea.responsable_id.is_not(None),
                            Tarea.vence_en.is_not(None), Tarea.vence_en <= ahora + timedelta(hours=24))
    )).scalars().all()
    if not tareas:
        return 0
    recientes = await salida.avisados(sesion, "plazo", 20)
    tz = zona()
    n = 0
    for t in tareas:
        destino = f"tarea:{t.id}"
        if destino in recientes or reglas.vencida_o_pasada(t, ahora, tz)[1]:
            continue
        local = t.vence_en.astimezone(tz)
        cuando = local.strftime("%d/%m %H:%M") if t.con_hora else local.strftime("%d/%m")
        estado = "Venció" if reglas.vencida_o_pasada(t, ahora, tz)[0] else "Vence"
        salida.avisar(sesion, t.responsable_id, f"{estado} {cuando}: {t.titulo[:200]}", "plazo", destino=destino)
        n += 1
    # «tarea.vencida» para las reglas de Qillqa (2026-11-12, auditoría de integraciones, pendiente 7): una vez por tarea y
    # vencimiento, solo lo vencido en las últimas 48 horas.
    por_contar = reglas.vencidas_por_contar(tareas, ahora, tz)
    ya = await salida.claves_emitidas(sesion, "tarea.vencida", [c for _, c in por_contar])
    contadas = 0
    for t, clave in por_contar:
        if clave in ya:
            continue
        salida.emitir(sesion, "tarea.vencida", f"tarea:{t.id}",
                      {"titulo": t.titulo, "responsable_id": t.responsable_id, "vence": t.vence_en.isoformat()}, clave=clave)
        contadas += 1
    if n or contadas:
        await sesion.commit()
    return n


# Vienen de agenda_reglas (2026-11-09); se dejan aquí por quien los importe de este módulo.
MINUTOS_RECORDATORIO = ar.MINUTOS_RECORDATORIO
HORA_AVISO_TODO_EL_DIA = ar.HORA_AVISO_TODO_EL_DIA


def momento_de_aviso(inicio: datetime, todo_el_dia: bool, tipo: str, minutos: int | None, tz) -> datetime | None:
    """Cuándo toca avisar un evento con UN recordatorio (el campo viejo). Pura."""
    momentos = ar.momentos_de_aviso(inicio, todo_el_dia, tipo, ar.recordatorios_de(None, minutos), tz)
    return momentos[0][1] if momentos else None


# Cuánto adelante se miran las ocurrencias: el recordatorio más lejano que ofrece la ficha (una semana) y un día.
VENTANA_RECORDATORIOS = timedelta(days=8)


async def recordatorios_eventos(sesion: AsyncSession) -> int:
    """Aviso en la campana del responsable y de los participantes del equipo, y el evento «evento.recordatorio» (que el
    chat lleva al tema Agenda), cuando llega cada recordatorio de una ocurrencia de un evento confirmado. Desde el
    2026-11-09: varios recordatorios por evento y también las series, por ocurrencia («<inicio>|<minutos>» en
    `recordatorios_avisados`). Hace commit."""
    ahora = reglas.ahora_utc()
    tz = zona()
    eventos = (await sesion.execute(
        select(EventoAgenda).where(
            # Solo lo confirmado: una solicitud por confirmar no se recuerda (2026-10-18).
            # De una serie decide el estado de cada fecha (2026-11-24): la suspendida puede tener fechas que sí van.
            (EventoAgenda.recurrencia.is_not(None) & EventoAgenda.estado.notin_(ar.SOLICITUD))
            | ((EventoAgenda.estado == "confirmado") & (EventoAgenda.inicio >= ahora - timedelta(hours=1)) & (EventoAgenda.inicio <= ahora + VENTANA_RECORDATORIOS)),
            # Lo reservado no recuerda: el recordatorio es un aviso (2026-12-09).
            EventoAgenda.privado.is_(False),
        )
    )).scalars().all()
    # Una ordinaria omitida (Semana de representación o receso) tampoco se recuerda: antes el calendario la quitaba y el
    # recordatorio salía igual (2026-12-21).
    from minka.api_agenda import reglas_ordinarias

    ordinarias = await reglas_ordinarias(sesion, list(eventos), ahora - timedelta(hours=1), ahora + VENTANA_RECORDATORIOS)
    n = 0
    cambio = False
    for e in eventos:
        lista = ar.recordatorios_de(e.recordatorios, e.recordatorio_minutos)
        avisados = set(e.recordatorios_avisados or [])
        if not e.recurrencia and e.recordatorio_avisado_en is not None and not avisados:
            continue  # avisado con la regla vieja (un solo recordatorio), antes de esta versión
        nuevos: list[str] = []
        for inicio, _fin in ar.ocurrencias(e.inicio, e.fin, e.recurrencia, e.excepciones, ahora - timedelta(hours=1),
                                           ahora + VENTANA_RECORDATORIOS, tz):
            if oc.estado_en(getattr(e, "ocurrencias", None) if e.recurrencia else None, inicio.astimezone(tz).date().isoformat(),
                            e.estado) != "confirmado":
                continue
            if ordinarias.de(e.id, e.tipo, e.recurrencia, inicio.astimezone(tz).date().isoformat(), e.titulo).omitir:
                continue
            toca, claves = ar.recordatorio_que_toca(ar.momentos_de_aviso(inicio, e.todo_el_dia, e.tipo, lista, tz), inicio,
                                                     avisados, ahora)
            nuevos += claves
            if toca is None:
                continue
            minutos = toca[0]
            local = inicio.astimezone(tz)
            # De una serie, lo de ESTA fecha (2026-11-11): sin el ordinal ni el responsable de la primera sesión.
            propio = oc.de_la_ocurrencia({"titulo": e.titulo, "recurrencia": e.recurrencia, "responsable_id": e.responsable_id},
                                         local.date().isoformat(), e.inicio.astimezone(tz).date().isoformat(),
                                         getattr(e, "ocurrencias", None))
            titulo, responsable_id = propio["titulo"], propio["responsable_id"]
            hora = "todo el día" if e.todo_el_dia else local.strftime("%H:%M")
            texto = f"Recordatorio: {local.strftime('%d/%m')} {hora} · {titulo[:160]}" + (f" · {e.lugar[:60]}" if e.lugar else "")
            destinatarios = {responsable_id} if responsable_id else set()
            destinatarios |= set((await sesion.execute(
                select(EventoParticipante.usuario_id).where(EventoParticipante.evento_id == e.id, EventoParticipante.usuario_id.is_not(None))
            )).scalars().all())
            if not destinatarios and e.creado_por:
                destinatarios = {e.creado_por}
            for uid in destinatarios:
                salida.avisar(sesion, uid, texto, "agenda", destino=f"evento:{e.id}")
            salida.emitir(sesion, "evento.recordatorio", f"evento:{e.id}",
                          {"titulo": titulo, "tipo": e.tipo, "inicio": inicio.isoformat(), "lugar": e.lugar,
                           "responsable_id": responsable_id, "minutos": minutos,
                           "falta": ar.describir_recordatorio(minutos) if minutos >= 0 else "mañana",
                           "repeticion": ar.describir_recurrencia(e.recurrencia, local) if e.recurrencia else ""},
                          clave=f"evento:{e.id}:recordatorio:{inicio.isoformat()}:{minutos}")
            n += 1
        if nuevos:
            e.recordatorios_avisados = (list(e.recordatorios_avisados or []) + nuevos)[-60:]
            e.recordatorio_avisado_en = ahora
            cambio = True
    if n or cambio:
        await sesion.commit()
    return n


async def bucle(intervalo: int = 900) -> None:
    """Recordatorios de plazo cada `intervalo` segundos (lo lanza main.py). Un fallo no
    detiene la API: se anota y se reintenta en la vuelta siguiente."""
    from minka.db import SesionMinka

    await asyncio.sleep(30)
    while True:
        try:
            async with SesionMinka() as sesion:
                from minka import agenda_detectada
                from minka import tareas_automaticas

                await tareas_automaticas.sincronizar(sesion, forzar=True)
                # Lo detectado en los documentos, vinculado y sin duplicados (2026-10-12): al
                # arrancar (primera vuelta) y en cada vuelta; idempotente.
                try:
                    await agenda_detectada.reconciliar(sesion)
                except Exception as e:  # noqa: BLE001
                    await sesion.rollback()
                    log.warning("Reconciliar la agenda detectada: %s", e)
                n = await recordatorios(sesion)
                if n:
                    log.info("Recordatorios de plazo enviados: %s", n)
                m = await recordatorios_eventos(sesion)
                if m:
                    log.info("Recordatorios de eventos enviados: %s", m)
        except asyncio.CancelledError:
            raise
        except Exception as e:  # noqa: BLE001
            log.warning("Recordatorios de tareas: %s", e)
        await asyncio.sleep(intervalo)


async def evento_parecido(sesion: AsyncSession, titulo: str, inicio_iso: str, todo_el_dia: bool) -> dict | None:
    """El evento de la Agenda que ya es esta actividad (mismo día y título parecido: Jaccard
    ≥ 0,6, +0,25 a la misma hora): la misma citación llega dos veces, o la actividad se
    agendó antes de llegar el oficio. Así se vincula en vez de duplicarse. Lo usan Recibidos
    y el pegado de la Agenda (2026-10-11)."""
    from datetime import date as _date, time as _time

    tz = zona()
    try:
        dia = _date.fromisoformat((inicio_iso or "")[:10])
    except ValueError:
        return None
    ini = datetime.combine(dia, _time.min, tz)
    filas = (await sesion.execute(select(EventoAgenda).where(
        EventoAgenda.inicio >= ini, EventoAgenda.inicio < ini + timedelta(days=1),
        EventoAgenda.estado != "cancelado"))).scalars().all()
    mejor, puntaje = None, 0.0
    hora = inicio_iso[11:16] if len(inicio_iso) >= 16 else ""
    for e in filas:
        misma_hora = bool(hora and not todo_el_dia and not e.todo_el_dia and e.inicio.astimezone(tz).strftime("%H:%M") == hora)
        p = reglas.parecido(titulo, e.titulo, misma_hora)
        if p >= reglas.UMBRAL_PARECIDO and p > puntaje:
            mejor, puntaje = e, p
    if mejor is None:
        return None
    from minka.agenda_reglas import ESTADOS

    return {"id": mejor.id, "titulo": mejor.titulo, "inicio": mejor.inicio.astimezone(tz).isoformat(), "parecido": round(puntaje, 2),
            "estado": mejor.estado, "estado_nombre": ESTADOS.get(mejor.estado, mejor.estado)}


async def tarea_parecida(sesion: AsyncSession, titulo: str, fecha: str | None = None, excluir_id: int | None = None) -> dict | None:
    """La tarea que ya es esta (2026-10-18, «avisar si ya existe algo parecido»): entre las abiertas
    y las cerradas de los últimos 30 días, la de título más parecido (`reglas.parecido` ≥ 0,6; +0,25
    si vence el mismo día). La usan el alta rápida, la ficha, el pegado del prompt y el chat."""
    if not (titulo or "").strip():
        return None
    tz = zona()
    desde = reglas.ahora_utc() - timedelta(days=30)
    consulta = select(Tarea).where((Tarea.estado.in_(reglas.ABIERTOS)) | (Tarea.cerrada_en >= desde))
    if excluir_id:
        consulta = consulta.where(Tarea.id != excluir_id)
    filas = (await sesion.execute(consulta.order_by(Tarea.id.desc()).limit(3000))).scalars().all()
    dia = (fecha or "")[:10]
    mejor, puntaje = None, 0.0
    for t in filas:
        mismo = bool(dia and t.vence_en and t.vence_en.astimezone(tz).date().isoformat() == dia)
        p = reglas.parecido(titulo, t.titulo, mismo)
        if p >= reglas.UMBRAL_PARECIDO and p > puntaje:
            mejor, puntaje = t, p
    if mejor is None:
        return None
    return {"id": mejor.id, "titulo": mejor.titulo, "estado": mejor.estado, "estado_nombre": reglas.ETIQUETA_ESTADO.get(mejor.estado, mejor.estado),
            "vence_fecha": mejor.vence_en.astimezone(tz).date().isoformat() if mejor.vence_en else None,
            "responsable": (await nombres_usuarios(sesion, {mejor.responsable_id})).get(mejor.responsable_id or 0, ""),
            "parecido": round(puntaje, 2)}


async def anunciar_evento(sesion: AsyncSession, e: EventoAgenda, usuario: Usuario | None, clave: str | None = None) -> None:
    """`evento.creado` (el tema «Agenda» del chat lo cuenta como «Agendado») solo cuando el evento
    está CONFIRMADO: una solicitud por confirmar se anuncia al confirmarla (2026-10-18). La clave
    del evento del sistema es la del evento de la agenda: confirmar dos veces no lo repite. `clave` (2026-11-24): otra, para lo
    que se confirma de nuevo tras descartarlo o volverlo a «por confirmar» (antes se contó y se retiró).

    Desde el 2026-11-09 (Edison: «que todos los temas estén operativos al 100 %»), también:
    - la SOLICITUD por confirmar, como `evento.solicitado` (el tema «Solicitudes de reunión»), una vez por evento;
    - lo confirmado que salió de un recibido (vínculo `entrada:N`), como `entrada.agendada` (el tema «Atendidos ·
      Agendados»), una vez por recibido y evento (`anunciar_recibidos`)."""
    from minka import agenda_reglas

    if getattr(e, "privado", False):
        return   # reservado: nada sale hasta publicarlo (2026-12-09)
    quien = usuario.id if usuario else None
    if e.estado == agenda_reglas.POR_CONFIRMAR:
        # Lo detectado en un documento NUESTRO (2026-12-15, Edison: «eso no es una solicitud de reunión… nosotros estamos
        # invitando»): un oficio que emitimos no es nadie pidiéndonos reunión. Espera en «Por confirmar» sin avisar; al
        # confirmarlo sale como «Agendado». Lo que llega por la Mesa de Partes (vínculo `entrada:`) sí se avisa.
        if getattr(e, "origen", "") == "detectado" and (getattr(e, "externo_id", "") or "").startswith("doc:"):
            return
        salida.emitir(sesion, "evento.solicitado", f"evento:{e.id}", datos_solicitud(e),
                      clave=f"evento:{e.id}:solicitado", usuario_id=quien)
        return
    if not agenda_reglas.anunciable(e.estado):
        return
    salida.emitir(sesion, "evento.creado", f"evento:{e.id}",
                  {"titulo": e.titulo, "tipo": e.tipo, "inicio": e.inicio.isoformat(), "lugar": e.lugar,
                   "responsable_id": e.responsable_id,
                   "repeticion": ar.describir_recurrencia(e.recurrencia, e.inicio.astimezone(zona())) if e.recurrencia else ""},
                  clave=clave, usuario_id=quien)
    await anunciar_recibidos(sesion, e, usuario)


def datos_solicitud(e: EventoAgenda) -> dict:
    """Lo que cuenta `evento.solicitado` (redaccion_chat.solicitud_reunion de Qillqa): qué se pide, de qué tipo, cuándo
    y dónde, y el detalle (quién convoca, cómo confirmar)."""
    return {"titulo": e.titulo, "tipo": e.tipo, "tipo_nombre": ar.TIPOS.get(e.tipo, e.tipo), "inicio": e.inicio.isoformat(),
            "lugar": e.lugar or "", "descripcion": e.descripcion or "", "todo_el_dia": bool(e.todo_el_dia)}


def _entradas_de(destinos: list[str]) -> list[int]:
    """Los recibidos («entrada:N») entre los vínculos, sin repetir y en su orden."""
    return list(dict.fromkeys(int(d.split(":", 1)[1]) for d in destinos or []
                              if d.startswith("entrada:") and d.split(":", 1)[1].isdigit()))


async def anunciar_recibidos(sesion: AsyncSession, e: EventoAgenda, usuario: Usuario | None,
                             destinos: list[str] | None = None, solo_para_agendar: bool = False) -> int:
    """`entrada.agendada` por cada recibido vinculado a un evento CONFIRMADO: de él salió la actividad de la agenda
    (2026-11-09). `destinos`: los vínculos que cuentan (por omisión, todos los del evento). `solo_para_agendar`: solo
    los recibidos cuya atención es «agendar» (al vincular un evento que ya estaba: un recibido que solo lo cita o le da
    seguimiento no «pasó a la agenda»). El asunto y el remitente, de la Mesa de Partes («recibidos.v1») si está. La
    clave es por recibido y evento: el mismo hecho nunca dos veces. → cuántos emitió. Sin commit."""
    from minka import agenda_reglas

    if not agenda_reglas.anunciable(e.estado):
        return 0
    if destinos is None:
        destinos = (await vinculos_de(sesion, [f"evento:{e.id}"])).get(f"evento:{e.id}", [])
    ids = _entradas_de(destinos)
    if not ids:
        return 0
    recibidos = opcional("recibidos.v1")
    fichas = await recibidos.fichas(ids) if recibidos is not None else {}
    if solo_para_agendar:
        ids = [i for i in ids if (fichas.get(i) or {}).get("atencion") == "agendar"]
    agendado = f"{e.titulo} · {e.inicio.astimezone(zona()):%d/%m/%Y}"
    for i in ids:
        f = fichas.get(i) or {}
        salida.emitir(sesion, "entrada.agendada", f"entrada:{i}",
                      {"asunto": f.get("asunto") or f.get("documento") or "", "remitente": f.get("remitente") or "",
                       "agendado": agendado, "evento": f"evento:{e.id}"},
                      clave=f"entrada:{i}:agendada:evento:{e.id}", usuario_id=usuario.id if usuario else None)
    return len(ids)
